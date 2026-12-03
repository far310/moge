import { and, eq, desc, or, sql, count, max } from 'drizzle-orm';
import { db, lock, type TX } from '@/server/db/index';
import { communityTemplates as templates, communityVersions as versions, templateUnlocks as unlocks,
  users, creditLedger, audit, communityReports, assets } from '@/server/db/schema';
import { requireThat } from "@/server/http/problem";
import { hash } from "@/server/security/crypto";
import { bytesOf } from "@/server/services/resume/byte-size";
import { getConfig } from '../settings/config';
import { communityDraftSchema, newCommunityDraft } from "@/features/templates/community/community";
import { samplePortraitPath } from "@/features/templates/config/sample-portrait";
import type { CommunityDraft, StoredCommunityDraft } from "@/types/business/templates/community";
import { templateCoverImageSchema } from "./template-cover";
import { createResume } from "@/features/resume/model/model";
import type { Appearance, Resume } from "@/types/business/resume/model";
import { createCloudInTransaction, owner, materialize } from '../resume/documents';
import { ledger, idempotent } from '../account/credits';
import { storage } from '../assets/storage';
import { publishedThemes } from './themes';
import type { User } from '@/server/auth/session';

// Material is copied into the independent submission. Private object URLs never become public.
export async function freezeAssets<T extends Resume | CommunityDraft>(user: User, value: T) {
  let raw = JSON.stringify(value);
  const ids = [...new Set([...raw.matchAll(/\/api\/platform\/assets\/([a-f0-9-]{36})(?:\?[^\s"\\)]*)?/g)].map(m=>m[1]))];
  for (const id of ids) {
    const [a] = await db().select().from(assets).where(and(eq(assets.id,id),eq(assets.ownerId,user.id)));
    requireThat(a,403,'素材不属于当前账号，请移除后重新提交');
    await owner(user,a.documentId);
    const {data,error} = await storage().download(a.path);
    requireThat(data && !error,503,'素材复制失败，未完成投稿');
    const dataUrl = 'data:'+a.mime+';base64,'+Buffer.from(await data.arrayBuffer()).toString('base64');
    raw = raw.replace(new RegExp('/api/platform/assets/'+id+'(?:\\?[^\\s"\\\\)]*)?','g'), dataUrl);
  }
  requireThat(!raw.includes('moge-photo:'),400,'照片未还原，请先完成旧数据迁移');
  return JSON.parse(raw) as T;
}
/** 校验投稿的当前纸面及正文素材，兼容生成稿引用的固定公开示例照。 */
function validateMaterials({ coverImage: _coverImage, ...draft }: StoredCommunityDraft) {
  const images = [...draft.markdown.matchAll(/!\[[^\]]*\]\(([^\s)]+)(?:\s+[^)]*)?\)/g)].map(m=>m[1]);
  if (draft.appearance.photo) images.push(draft.appearance.photo);
  for (const src of images) {
    // 仅放行随应用部署的示例照，已有稿件也可直接重新提审。
    if (src === samplePortraitPath) continue;
    requireThat(/^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(src),400,'模板图片需嵌入 PNG/JPG/WebP，请上传或移除外链图片');
    requireThat(Buffer.byteLength(src) <= 1500000,400,'每张模板图片最多 1MB');
  }
  requireThat(!draft.markdown.includes('/api/platform/assets/'),400,'仍含私有素材引用');
  requireThat(bytesOf(draft)<2000000,413,'模板内容与内嵌素材合计不得超过 2MB');
  requireThat(draft.appearance.css.length <= 12000,400,'模板 CSS 最多 12,000 字符');
}
async function editable(tx: TX, user: User, id: string) {
  const [t] = await tx.select().from(templates).where(eq(templates.id,id));
  requireThat(t && t.authorId === user.id,404,'投稿不存在');
  const [u] = await tx.select().from(users).where(eq(users.id,user.id));
  requireThat(!u.submissionPaused,403,'该账号的模板投稿已暂停，请联系平台处理','SUBMISSION_PAUSED');
  return t;
}
/** 首次保存可以直接提交工作台内容，也可从本人简历另存为独立的投稿草稿。 */
export async function newSubmission(user: User, sourceId?: string, value?: unknown, requestId?: string, coverImage?: string) {
  requireThat(!sourceId || value === undefined, 400, '请选择导入简历或保存新稿件');
  let draft: StoredCommunityDraft =
    value === undefined ? newCommunityDraft : await prepareSubmission(user, value);
  if (sourceId) {
    const d = await owner(user,sourceId);
    requireThat(d.sourceKind !== 'community',409,'社区模板创建的简历不能再次投稿，请提交原创版式');
    const live = (await materialize(sourceId)).resume;
    // 投稿只导入当前纸面，简历的自定义样式暂存继续留在原稿中。
    draft = {...draft,name:live.title,markdown:live.markdown,appearance:communityDraftSchema.shape.appearance.parse(live.appearance)};
    draft = await freezeAssets(user,draft) as CommunityDraft;
  }
  if (coverImage) draft = { ...draft, coverImage: templateCoverImageSchema.parse(coverImage) };
  return db().transaction(tx => {
    /** 在同一事务中检查账号权限并创建独立稿件。 */
    async function insertDraft() {
      await lock(tx,'user:'+user.id);
      const [u]=await tx.select().from(users).where(eq(users.id,user.id));
      requireThat(!u.submissionPaused,403,'模板投稿已暂停');
      if (sourceId) { const d=await owner(user,sourceId,tx); requireThat(d.sourceKind!=='community',409,'不接受社区模板衍生投稿'); }
      const [saved] = await tx.insert(templates).values({authorId:user.id,sourceDocumentId:sourceId,draft}).returning();
      return {id:saved.id};
    }
    // 同一工作台首次保存遇到断线时，可用原请求标识重试。
    return requestId
      ? idempotent(tx, user.id, 'community-draft:' + requestId, { sourceId, value }, insertDraft)
      : insertDraft();
  });
}
/** 校验价格和素材。旧草稿继承公共主题，新工作台保留用户明确保存的样式。 */
async function prepareSubmission(user: User, value: unknown) {
  const parsed=communityDraftSchema.parse(value), c=await getConfig();
  requireThat(parsed.price<=c.credits.maxTemplatePrice,400,'价格超过平台当前积分上限');
  const themes=await publishedThemes(),theme=themes.find(t=>t.id===parsed.appearance.theme);
  requireThat(theme,400,'请选择平台公共主题');
  const draft=await freezeAssets(user,{
    ...parsed,
    appearance: parsed.appearance.templateBaseStyle ? parsed.appearance : {
      ...parsed.appearance,
      layout: parsed.appearance.layout ?? theme.style,
      css: parsed.appearance.css || theme.css,
    },
  });
  validateMaterials(draft);
  return draft;
}

/** 保存当前稿件修订，已锁定或过期的编辑必须重新读取。 */
export async function saveSubmission(user: User,id: string,value: unknown,expected: number,coverImage?: string) {
  const draft = await prepareSubmission(user, value);
  // 每次保存把封面和同一次编辑的正文、版式绑定；旧调用不会误沿用上一稿封面。
  const stored = coverImage ? { ...draft, coverImage: templateCoverImageSchema.parse(coverImage) } : draft;
  return db().transaction(async tx=>{
    await lock(tx,'template:'+id);
    const t=await editable(tx,user,id);
    requireThat(t.status!=='pending',409,'待审稿件不能修改，请先撤回');
    requireThat(t.draftRevision===expected,409,'另一处已修改稿件，请重新加载','REVISION_CONFLICT');
    const [saved]=await tx.update(templates).set({draft:stored,draftRevision:expected+1,status:'draft',updatedAt:new Date()}).where(eq(templates.id,id)).returning();
    return { ...saved, ...draftSummary(saved.draft) };
  });
}
/** 锁定作者确认过的草稿修订，审核队列只接受尚未发布的版本。 */
export async function submit(user: User,id: string,expected: number,confirmed: boolean,coverImage?: string) {
  requireThat(confirmed,400,'请先预览并确认隐私清理、原创和公开授权');
  const config=await getConfig();
  return db().transaction(async tx=>{
    await lock(tx,'template:'+id);
    const t=await editable(tx,user,id);
    requireThat(t.draftRevision===expected && t.status!=='pending',409,'稿件已变化，请重新预览确认');
    if (t.publishedVersion) {
      const [published] = await tx.select({ revision: versions.revision })
        .from(versions).where(eq(versions.id, t.publishedVersion));
      requireThat(published?.revision !== expected, 409, '当前版本已审核通过，请保存修改后再提交', 'ALREADY_PUBLISHED');
    }
    const draft=communityDraftSchema.parse(t.draft); validateMaterials(draft);
    requireThat(draft.price<=config.credits.maxTemplatePrice,409,'价格超过当前上限，请调整后提交');
    // 旧稿首次提审时允许补上封面，原有封面继续绑定已确认的稿件。
    const cover = t.draft.coverImage ?? (coverImage && templateCoverImageSchema.parse(coverImage));
    await tx.update(templates).set({
      ...(cover ? { draft: { ...t.draft, coverImage: cover } } : {}),
      status:'pending',submittedRevision:expected,reviewReason:'',updatedAt:new Date(),
    }).where(eq(templates.id,id));
    await tx.insert(audit).values({actor:user.wallet,action:'community.submit',target:id,detail:{revision:expected,privacyConfirmed:true,originalConfirmed:true}});
    return {ok:true};
  });
}
export async function withdraw(user: User,id: string) {
  return db().transaction(async tx=>{
    await lock(tx,'template:'+id); const t=await editable(tx,user,id);
    requireThat(t.status==='pending',409,'当前稿件未在审核');
    await tx.update(templates).set({status:'draft',submittedRevision:null,updatedAt:new Date()}).where(eq(templates.id,id));
    await tx.insert(audit).values({actor:user.wallet,action:'community.withdraw',target:id});
    return {ok:true};
  });
}
export async function review(admin: User,id: string,revision: number,approve: boolean,reason: string) {
  requireThat(approve || reason.trim().length>=3,400,'退回请填写至少3字原因');
  return db().transaction(async tx=>{
    await lock(tx,'template:'+id);
    const [t]=await tx.select().from(templates).where(eq(templates.id,id));
    requireThat(t && t.status==='pending' && t.submittedRevision===revision && t.draftRevision===revision,409,'待审版本已变化，请重新读取');
    await lock(tx,'user:'+t.authorId);
    const [u]=await tx.select().from(users).where(eq(users.id,t.authorId));
    requireThat(!approve || !u.submissionPaused,409,'作者投稿已暂停，无法上架');
    let versionId=t.publishedVersion;
    if (approve) {
      validateMaterials(t.draft);
      // 暂存样式用于切换预设后的恢复，不进入公开快照或下载源码。
      const { customAppearance: _customAppearance, ...value } = t.draft;
      const [v]=await tx.insert(versions).values({templateId:id,revision,value}).returning();
      versionId=v.id;
    }
    await tx.update(templates).set({status:approve?'draft':'returned',reviewReason:reason,publishedVersion:versionId,
      ...(approve?{active:true,firstPublishedAt:t.firstPublishedAt||new Date()}:{}),updatedAt:new Date()}).where(eq(templates.id,id));
    await tx.insert(audit).values({actor:admin.wallet,action:approve?'community.approve':'community.return',target:id,detail:{revision,versionId,reason}});
    return {ok:true};
  });
}
export async function setListing(admin: User,id: string,active: boolean,reason: string) {
  requireThat(reason.trim().length>=3,400,'填写操作原因');
  return db().transaction(async tx=>{
    await lock(tx,'template:'+id);
    const [t]=await tx.select().from(templates).where(eq(templates.id,id));
    requireThat(t?.publishedVersion,409,'没有已审核版本');
    await lock(tx,'user:'+t.authorId);
    const [u]=await tx.select().from(users).where(eq(users.id,t.authorId));
    requireThat(!active || !u.submissionPaused,409,'作者投稿已暂停，不能上架');
    await tx.update(templates).set({active}).where(eq(templates.id,id));
    await tx.insert(audit).values({actor:admin.wallet,action:active?'community.list':'community.unlist',target:id,detail:{reason}});
    return {ok:true};
  });
}
const useStats = () => db().select({templateId:unlocks.templateId,
  uses:count().as('uses'), weekUses:sql.raw("count(*) filter (where created_at >= now() - interval '7 days')::int").as('week_uses'),
  latest:max(unlocks.createdAt).as('latest')}).from(unlocks).where(and(eq(unlocks.valid,true),sql.raw("settlement <> 'self'"))).groupBy(unlocks.templateId).as('stats');
export async function discover(user: User|null,params: URLSearchParams) {
  const stats=useStats();
  const mine=user?eq(unlocks.userId,user.id):sql.raw('false');
  const sort=params.get('sort'),filter=params.get('filter');
  const sorting=sort==='latest'?desc(templates.firstPublishedAt):sort==='total'?desc(stats.uses):desc(stats.weekUses);
  const q=(params.get('q')||'').slice(0,100),category=(params.get('category')||'').slice(0,50);
  const conditions=[or(eq(templates.active,true),...(user?[eq(unlocks.userId,user.id),eq(templates.authorId,user.id)]:[])),
    filter==='unlocked'?mine:filter==='free'?sql.raw("(community_versions.value->>'price')::int = 0"):filter==='paid'?sql.raw("(community_versions.value->>'price')::int > 0"):undefined,
    q ? or(sql`${versions.value}->>'name' ilike ${'%'+q+'%'}`, sql`${versions.value}->>'role' ilike ${'%'+q+'%'}`) : undefined,
    category?sql.join([sql.raw("community_versions.value->>'category' = "),sql.param(category)]):undefined];
  // 目录只返回卡片字段和封面地址，图片与稿件正文按需请求。
  const base=()=>db().select({
    t: { id: templates.id, active: templates.active, firstPublishedAt: templates.firstPublishedAt, authorId: templates.authorId },
    v: {
      id: versions.id,
      name: sql<string>`${versions.value}->>'name'`,
      description: sql<string>`${versions.value}->>'description'`,
      category: sql<string>`${versions.value}->>'category'`,
      price: sql<number>`(${versions.value}->>'price')::int`,
      hasCover: sql<boolean>`${versions.value} ? 'coverImage'`,
      paperSize: sql<Appearance["paperSize"] | null>`${versions.value}->'appearance'->>'paperSize'`,
    },
    author:{nickname:users.nickname,wallet:users.wallet},
    unlock:unlocks,
    stats:{uses:stats.uses,weekUses:stats.weekUses},
  })
    .from(templates).innerJoin(versions,eq(templates.publishedVersion,versions.id)).innerJoin(users,eq(users.id,templates.authorId))
    .leftJoin(unlocks,and(eq(unlocks.templateId,templates.id),mine)).leftJoin(stats,eq(stats.templateId,templates.id)).where(and(...conditions));
  const page=Math.max(1,Math.min(100000,Number(params.get('page'))||1)),size=15;
  const rows=await base().orderBy(sorting,desc(stats.latest),desc(templates.firstPublishedAt),templates.id).limit(size).offset((page-1)*size);
  const [{total}]=await db().select({total:count()}).from(templates).innerJoin(versions,eq(templates.publishedVersion,versions.id))
    .leftJoin(unlocks,and(eq(unlocks.templateId,templates.id),mine)).where(and(...conditions));
  return {rows:rows.map(({t,v,author,unlock,stats:s})=>({id:t.id,name:v.name,description:v.description,category:v.category,price:v.price,
    cover:t.active && v.hasCover ? `/api/platform/community/${t.id}/cover?version=${v.id}` : undefined,
    paperSize:v.paperSize ?? undefined,
    versionId:v.id,author:{nickname:author.nickname||'墨格创作者',avatar:author.wallet.slice(-12)},
    active:t.active,publishedAt:t.firstPublishedAt,uses:Number(s?.uses)||0,weekUses:Number(s?.weekUses)||0,
    unlocked:!!unlock,acquiredVersion:unlock?.versionId,own:t.authorId===user?.id})),total,page,size};
}

/** 仅读取当前在架版本封面，草稿、下架作品和历史封面不能通过该地址访问。 */
export async function publishedCommunityCover(id: string, version: string) {
  const [row] = await db().select({ image: sql<string | null>`${versions.value}->>'coverImage'` })
    .from(templates).innerJoin(versions, eq(templates.publishedVersion, versions.id))
    .where(and(eq(templates.id, id), eq(templates.active, true), eq(versions.id, version)));
  return row?.image ? Buffer.from(row.image, "base64") : null;
}
export async function templateVersion(id: string,user: User|null,requested?: string,source=false) {
  const [t]=await db().select().from(templates).where(eq(templates.id,id));
  requireThat(t?.publishedVersion,404,'模板尚未上架');
  const [unlock]=user?await db().select().from(unlocks).where(and(eq(unlocks.templateId,id),eq(unlocks.userId,user.id))):[];
  const own=t.authorId===user?.id;
  requireThat(t.active || own || unlock,404,'模板已下架');
  requireThat(!source || own || unlock,403,'成功获取后开放模板源码','TEMPLATE_LOCKED');
  const vid=requested || (source && unlock?unlock.versionId:t.publishedVersion);
  // Only already acquired or currently reviewed versions can be selected.
  requireThat(own || vid===t.publishedVersion && t.active || (vid===unlock?.versionId || unlock?.acquiredVersions.includes(vid)),403,'此版本尚未取得');
  const [v]=await db().select().from(versions).where(and(eq(versions.id,vid),eq(versions.templateId,id)));
  requireThat(v,404,'版本不存在');
  return {t,v,unlock};
}
export async function acquire(user: User,id: string,versionId: string,price: number,requestId: string) {
  return db().transaction(tx=>idempotent(tx,user.id,'acquire:'+requestId,{id,versionId,price},async()=>{
    await lock(tx,'template:'+id);
    const [t]=await tx.select().from(templates).where(eq(templates.id,id));
    requireThat(t?.publishedVersion,404,'模板未发布');
    for (const uid of [...new Set([user.id,t.authorId])].sort()) await lock(tx,'user:'+uid);
    const [u]=await tx.select().from(users).where(eq(users.id,user.id));
    requireThat(!u.acquisitionPaused,403,'模板获取已暂停，已有简历仍可编辑导出','ACQUISITION_PAUSED');
    const [existing]=await tx.select().from(unlocks).where(and(eq(unlocks.userId,u.id),eq(unlocks.templateId,id)));
    requireThat(t.active || existing || t.authorId===u.id,409,'模板已下架');
    const allowed=versionId===t.publishedVersion && t.active || versionId===existing?.versionId || existing?.acquiredVersions.includes(versionId) || t.authorId===u.id;
    requireThat(allowed,409,'模板版本已变化，请重新预览确认','TEMPLATE_CHANGED');
    const [v]=await tx.select().from(versions).where(and(eq(versions.id,versionId),eq(versions.templateId,id)));
    requireThat(v && v.value.price===price,409,'模板价格已变化，请重新确认','TEMPLATE_CHANGED');
    const self=t.authorId===u.id;
    const settlement=self?'self':u.vip?'subsidy':price===0?'free':'paid';
    if (!existing && settlement==='paid') requireThat(u.credits>=price,409,'积分余额不足','INSUFFICIENT_CREDITS');
    const d=await createCloudInTransaction(tx,u,createResume(v.value.name+' · 我的简历',v.value.markdown,v.value.appearance),{sourceKind:'community',sourceTemplate:id,sourceVersion:v.id});
    if (!existing) {
      const [use]=await tx.insert(unlocks).values({userId:u.id,templateId:id,versionId:v.id,documentId:d.id,price,settlement,valid:!self,acquiredVersions:[v.id]}).returning();
      const rel={templateId:id,settlementId:use.id};
      if (price>0 && settlement==='paid') {
        await ledger(tx,u.id,-price,'debit','获取「'+v.value.name+'」',rel);
        await ledger(tx,t.authorId,price,'receipt','作品「'+v.value.name+'」首次有效使用',rel);
      } else if (price>0 && settlement==='subsidy') await ledger(tx,t.authorId,price,'subsidy','VIP 使用「'+v.value.name+'」平台补贴',rel);
    }
    if (existing && !existing.acquiredVersions.includes(v.id)) await tx.update(unlocks).set({acquiredVersions:[...new Set([existing.versionId,...existing.acquiredVersions,v.id])]}).where(eq(unlocks.id,existing.id));
    return {id:d.id};
  }));
}
/** 作者列表和保存响应只标识封面是否存在，图片本身由专用接口提供。 */
function draftSummary({ coverImage, ...draft }: StoredCommunityDraft) {
  return { draft, hasCover: !!coverImage };
}

/** 读取本人独立稿件及还原所需的已发布样式，作者端不下载封面原图。 */
export async function authorSubmission(user: User, id: string) {
  const [row] = await db().select({
    draft: templates,
    publishedRevision: versions.revision,
    publishedValue: versions.value,
  })
    .from(templates).leftJoin(versions, eq(templates.publishedVersion, versions.id))
    .where(and(eq(templates.id, id), eq(templates.authorId, user.id)));
  requireThat(row, 404, '投稿不存在');
  return {
    ...row.draft,
    ...draftSummary(row.draft.draft),
    publishedRevision: row.publishedRevision,
    defaultAppearance: row.publishedValue?.appearance,
  };
}

/** 返回作者的稿件状态和使用收益，附带已发布快照修订号。 */
export async function authorList(user: User) {
  const rows=await db().select({ draft: templates, publishedRevision: versions.revision })
    .from(templates).leftJoin(versions, eq(templates.publishedVersion, versions.id))
    .where(eq(templates.authorId,user.id)).orderBy(desc(templates.updatedAt));
  const stats=await db().select().from(useStats());
  const earnings=await db().select().from(creditLedger).where(and(eq(creditLedger.userId,user.id),or(eq(creditLedger.kind,'receipt'),eq(creditLedger.kind,'subsidy'))));
  return rows.map(({ draft: t, publishedRevision })=>({...t,...draftSummary(t.draft),publishedRevision,uses:Number(stats.find(s=>s.templateId===t.id)?.uses)||0,
    earned:earnings.filter(e=>e.templateId===t.id).reduce((n,e)=>n+e.amount,0),
    subsidies:earnings.filter(e=>e.templateId===t.id && e.kind==='subsidy').reduce((n,e)=>n+e.amount,0)}));
}
export async function restrict(admin: User,userId: string,acquisitionPaused: boolean,submissionPaused: boolean,reason: string) {
  requireThat(reason.trim().length>=3,400,'请填写证据及处理原因');
  return db().transaction(async tx=>{
    await lock(tx,'user:'+userId);
    const [u]=await tx.update(users).set({acquisitionPaused,submissionPaused,restrictionReason:reason}).where(eq(users.id,userId)).returning();
    requireThat(u,404,'用户不存在');
    await tx.insert(audit).values({actor:admin.wallet,action:'community.restrict',target:userId,detail:{acquisitionPaused,submissionPaused,reason}});
    return {ok:true};
  });
}
export async function markUse(admin: User,id: string,valid: boolean,reason: string) {
  requireThat(reason.trim().length>=3,400,'填写核查证据与原因');
  return db().transaction(async tx=>{
    const [r]=await tx.select().from(unlocks).where(eq(unlocks.id,id));
    requireThat(r && r.settlement!=='self',404,'使用记录不存在或为作者自用');
    await tx.update(unlocks).set({valid,exclusionReason:reason}).where(eq(unlocks.id,id));
    await tx.insert(audit).values({actor:admin.wallet,action:'community.usage',target:id,detail:{valid,reason}});
    return {ok:true};
  });
}
export { communityReports };
