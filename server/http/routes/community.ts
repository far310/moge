import { z } from 'zod';
import { and, eq, desc, count, or, inArray, sql } from 'drizzle-orm';
import { db } from '@/server/db';
import { currentUser } from "@/server/auth/session";
import { mustUser, mustAdmin } from "@/server/auth/permissions";
import { body } from "../body";
import { requireThat } from "../problem";
import { hash } from "@/server/security/crypto";
import { communityTemplates, communityVersions, creditLedger, users, templateUnlocks, communityReports, audit } from '@/server/db/schema';
import * as community from '@/server/services/templates/community';
import { rateLimit, adjustCredits } from '@/server/services/account/credits';
import { getTemplateDictionary } from '@/server/services/templates/template-dictionary';
import { templateCoverImageSchema } from '@/server/services/templates/template-cover';
import type { CommunityDraft } from '@/types/business/templates/community';
const uuid=z.string().uuid();
const result=(v:unknown,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'private, no-store'}});
const reason=z.string().trim().min(3).max(2000);
const pageParams=(p:URLSearchParams)=>({page:Math.max(1,Math.min(100000,Math.floor(Number(p.get('page')))||1)),size:[15,30,50].includes(Number(p.get('size')))?Number(p.get('size')):15});
/** 处理社区模板、投稿及关联的账户积分和后台审核请求。 */
export async function communityRoute(
  request: Request,
  path: string[],
  renderPaper?: (draft: CommunityDraft) => string,
): Promise<Response | null> {
  const route=path.join('/'),method=request.method,params=new URL(request.url).searchParams;
  const relevant=path[0]==='community' || ['account/credits','account/profile'].includes(route) ||
    path[0]==='admin' && (path[1]==='community' || path[1]==='users' && ['credits','restrictions'].includes(path[3]));
  if (!relevant) return null;
  if (route==='community' && method==='GET') return result(await community.discover(await currentUser(request),params));
  // 封面和目录分开读取，始终检查该版本是否仍在架。
  if (path[0]==='community' && path.length===3 && path[2]==='cover' && method==='GET') {
    const image = await community.publishedCommunityCover(uuid.parse(path[1]), uuid.parse(params.get('version')));
    requireThat(image, 404, '模板封面不存在');
    return new Response(new Uint8Array(image), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
  }
  if (path[0]==='community' && path.length===3 && path[2]==='preview' && method==='GET') {
    const {v}=await community.templateVersion(uuid.parse(path[1]),await currentUser(request),params.get('version')||undefined);
    // 通用路由遇到旧的路由清单时返回可重试错误，目录可继续展示发布封面。
    requireThat(renderPaper,503,'模板纸面暂时无法加载，请重试','PAPER_RENDERER_UNAVAILABLE');
    return result({
      html:renderPaper(v.value),
      paperSize:v.value.appearance.paperSize,
      fontSize:v.value.appearance.fontSize,
      fit:v.value.appearance.fit,
      // 公开照片已经包含在 HTML 中，客户端仅需要几何参数来恢复原始比例。
      portrait: v.value.appearance.photo ? {
        position: v.value.appearance.photoPosition,
        scale: v.value.appearance.photoScale,
        scaleY: v.value.appearance.photoScaleY,
        orientation: v.value.appearance.photoTransform,
      } : undefined,
    });
  }
  const u=await mustUser(request);
  // 作者仅可读取后台已启用的模板词条，不返回字典的其他分组或属性。
  if (route==='community/submission-options' && method==='GET') {
    const entries = await getTemplateDictionary();
    return result(entries.filter(({ active }) => active).map(({ namespace, code, label }) => ({
      namespace, code, label, active: true, metadata: {},
    })));
  }
  if (method!=='GET') {
    const ip=request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()||'local';
    await rateLimit('community:ip:'+ip,120);
    await rateLimit('community:user:'+u.id,path[1]==='submissions'?20:40);
  }
  if (route==='account/profile' && method==='PATCH') {
    const b=z.object({nickname:z.string().trim().min(1).max(40)}).parse(await body(request));
    await db().update(users).set(b).where(eq(users.id,u.id)); return result({ok:true});
  }
  if (route==='account/credits' && method==='GET') return result(await creditsFor(u.id,params));
  if (route==='community/mine' && method==='GET') return result(await community.authorList(u));
  if (route==='community/submissions' && method==='POST') {
    // 新建工作台首次保存直接写入完整稿件，旧入口仍可从简历复制。
    const b=z.object({sourceId:uuid.optional(),draft:z.unknown().optional(),requestId:uuid.optional(),coverImage:templateCoverImageSchema.optional()}).parse(await body(request, 2_360_000));
    return result(await community.newSubmission(u,b.sourceId,b.draft,b.requestId,b.coverImage),201);
  }
  if (path[0]==='community' && path[1]==='submissions' && path[2]) {
    const id=uuid.parse(path[2]);
    // 作者详情附带审核快照的修订号，稿件仍只对本人可读。
    if (method==='GET' && !path[3]) return result(await community.authorSubmission(u,id));
    if (method==='PATCH' && !path[3]) {
      const b=z.object({draft:z.unknown(),revision:z.number().int(),coverImage:templateCoverImageSchema.optional()}).parse(await body(request, 2_360_000));
      return result(await community.saveSubmission(u,id,b.draft,b.revision,b.coverImage));
    }
    if (path[3]==='submit' && method==='POST') {
      const b=z.object({revision:z.number().int(),confirmed:z.boolean(),coverImage:templateCoverImageSchema.optional()}).parse(await body(request));
      return result(await community.submit(u,id,b.revision,b.confirmed,b.coverImage));
    }
    if (path[3]==='withdraw' && method==='POST') return result(await community.withdraw(u,id));
  }
  if (path[0]==='community' && path.length===3) {
    const id=uuid.parse(path[1]);
    if (path[2]==='acquire' && method==='POST') {
      const b=z.object({versionId:uuid,price:z.number().int().nonnegative(),requestId:z.string().uuid()}).parse(await body(request));
      return result(await community.acquire(u,id,b.versionId,b.price,b.requestId),201);
    }
    if (path[2]==='source' && method==='GET') {
      const {v}=await community.templateVersion(id,u,params.get('version')||undefined,true);
      const { coverImage: _coverImage, ...source } = v.value;
      return result({versionId:v.id,...source});
    }
    if (path[2]==='versions' && method==='GET') {
      const {t,unlock}=await community.templateVersion(id,u,undefined,true);
      const rows=await db().select({id:communityVersions.id,revision:communityVersions.revision,createdAt:communityVersions.createdAt}).from(communityVersions)
        .where(and(eq(communityVersions.templateId,id),inArray(communityVersions.id,[...new Set([...(unlock?[unlock.versionId,...unlock.acquiredVersions]:[]),...(t.active || t.authorId===u.id?[t.publishedVersion!]:[])])]))).orderBy(desc(communityVersions.revision));
      return result(rows);
    }
    if (path[2]==='report' && method==='POST') {
      const b=z.object({reason}).parse(await body(request));
      await community.templateVersion(id,u);
      await rateLimit('community:reports:'+u.id,5,3600000);
      await db().insert(communityReports).values({templateId:id,userId:u.id,reason:b.reason});
      return result({ok:true});
    }
  }
  if (path[0]==='admin') {
    const admin=await mustAdmin(request);
    if (path[1]==='users' && path[2]) {
      const id=uuid.parse(path[2]);
      if (path[3]==='credits' && method==='GET') return result(await creditsFor(id,params));
      if (path[3]==='credits' && method==='POST') {
        const b=z.object({amount:z.number().int(),reason,requestId:z.string().uuid()}).parse(await body(request));
        return result(await adjustCredits(admin,id,b.amount,b.reason,b.requestId));
      }
      if (path[3]==='restrictions' && method==='PATCH') {
        const b=z.object({acquisitionPaused:z.boolean(),submissionPaused:z.boolean(),reason}).parse(await body(request));
        return result(await community.restrict(admin,id,b.acquisitionPaused,b.submissionPaused,b.reason));
      }
    }
    const {page,size}=pageParams(params),q=(params.get('q')||'').slice(0,100),filter=params.get('filter');
    if (route==='admin/community' && method==='GET') {
      const where=and(q?sql.join([sql.raw("community_templates.draft->>'name' ilike "),sql.param('%'+q+'%')]):undefined,
        ['pending','draft','returned'].includes(filter||'')?eq(communityTemplates.status,filter as 'pending'):filter==='active'?eq(communityTemplates.active,true):undefined);
      const [{total}]=await db().select({total:count()}).from(communityTemplates).where(where);
      const rows=await db().select({id:communityTemplates.id,draft:sql`${communityTemplates.draft} - 'coverImage'`,draftRevision:communityTemplates.draftRevision,status:communityTemplates.status,
        active:communityTemplates.active,publishedVersion:communityTemplates.publishedVersion,reviewReason:communityTemplates.reviewReason,updatedAt:communityTemplates.updatedAt,
        author:users.wallet,nickname:users.nickname}).from(communityTemplates).innerJoin(users,eq(users.id,communityTemplates.authorId)).where(where).orderBy(desc(communityTemplates.updatedAt),communityTemplates.id).limit(size).offset((page-1)*size);
      return result({rows,total,page,size});
    }
    if (route==='admin/community/usage' && method==='GET') {
      const userId=params.get('userId'),templateId=params.get('templateId');
      const where=and(userId?eq(templateUnlocks.userId,uuid.parse(userId)):undefined,templateId?eq(templateUnlocks.templateId,uuid.parse(templateId)):undefined);
      const [{total}]=await db().select({total:count()}).from(templateUnlocks).where(where);
      const rows=await db().select({id:templateUnlocks.id,userId:templateUnlocks.userId,templateId:templateUnlocks.templateId,
        wallet:users.wallet,accountCreatedAt:users.createdAt,creditGranted:users.creditGranted,settlement:templateUnlocks.settlement,price:templateUnlocks.price,valid:templateUnlocks.valid,
        exclusionReason:templateUnlocks.exclusionReason,createdAt:templateUnlocks.createdAt}).from(templateUnlocks).innerJoin(users,eq(users.id,templateUnlocks.userId)).where(where).orderBy(desc(templateUnlocks.createdAt)).limit(size).offset((page-1)*size);
      return result({rows,total,page,size});
    }
    if (route==='admin/community/reports' && method==='GET') {
      const where=filter==='resolved'?eq(communityReports.resolved,true):eq(communityReports.resolved,false);
      const [{total}]=await db().select({total:count()}).from(communityReports).where(where);
      const rows=await db().select().from(communityReports).where(where).orderBy(desc(communityReports.createdAt)).limit(size).offset((page-1)*size);
      return result({rows,total,page,size});
    }
    if (path[2]==='usage' && path[3] && method==='PATCH') {
      const b=z.object({valid:z.boolean(),reason}).parse(await body(request));
      return result(await community.markUse(admin,uuid.parse(path[3]),b.valid,b.reason));
    }
    if (path[2]==='reports' && path[3] && method==='PATCH') {
      const b=z.object({reason}).parse(await body(request));
      await db().transaction(async tx=>{
        const [r]=await tx.update(communityReports).set({resolved:true,resolution:b.reason}).where(eq(communityReports.id,uuid.parse(path[3]))).returning();
        requireThat(r,404,'举报不存在');
        await tx.insert(audit).values({actor:admin.wallet,action:'community.report',target:r.id,detail:{reason:b.reason}});
      });
      return result({ok:true});
    }
    if (path.length>=3 && path[1]==='community') {
      const id=uuid.parse(path[2]);
      if (method==='GET' && path.length===3) {
        const [t]=await db().select().from(communityTemplates).where(eq(communityTemplates.id,id)); requireThat(t,404,'稿件不存在');
        const [v]=t.publishedVersion?await db().select().from(communityVersions).where(eq(communityVersions.id,t.publishedVersion)):[];
        return result({id:t.id,draft:t.draft,revision:t.draftRevision,status:t.status,active:t.active,reviewReason:t.reviewReason,publishedRevision:v?.revision,published:v?.value});
      }
      if (path[3]==='review' && method==='POST') {
        const b=z.object({revision:z.number().int(),approve:z.boolean(),reason:z.string().max(2000).default('')}).parse(await body(request));
        return result(await community.review(admin,id,b.revision,b.approve,b.reason));
      }
      if (path[3]==='listing' && method==='PATCH') {
        const b=z.object({active:z.boolean(),reason}).parse(await body(request));
        return result(await community.setListing(admin,id,b.active,b.reason));
      }
    }
  }
  return result({message:'接口不存在'},404);
}
async function creditsFor(userId:string,params:URLSearchParams) {
  const {page,size}=pageParams(params),kind=params.get('filter');
  const where=and(eq(creditLedger.userId,userId),['initial','debit','receipt','subsidy','adjustment'].includes(kind||'')?eq(creditLedger.kind,kind as 'initial'):undefined);
  const [{total}]=await db().select({total:count()}).from(creditLedger).where(where);
  const rows=await db().select().from(creditLedger).where(where).orderBy(desc(creditLedger.createdAt),desc(creditLedger.id)).limit(size).offset((page-1)*size);
  const [u]=await db().select({balance:users.credits,granted:users.creditGranted}).from(users).where(eq(users.id,userId));
  requireThat(u,404,'用户不存在'); return {...u,rows,total,page,size};
}
