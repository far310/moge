import { config } from 'dotenv';
config({ path: '.env.local' });
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Pool } from 'pg';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { drizzle } from 'drizzle-orm/node-postgres';
import { and, eq } from 'drizzle-orm';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { db, closeDatabase } from '../server/db';
import { configSchema } from '../features/admin/settings/schema';
import { createResume } from '../features/resume/model/model';
import { samplePortraitPath } from '../features/templates/config/sample-portrait';
import { formatParallelLayout } from '../features/resume/markdown/parallel-layout';
import { formatSkillProgress } from '../features/resume/markdown/skill-progress';
import { communityRoute } from '../server/http/routes/community';
import { renderCommunityPreview } from '../pages/api/community-paper/[id]';
import { configs, users, communityTemplates, templateUnlocks } from '../server/db/schema';
import { seedThemes } from '../server/services/templates/themes';
import { getTemplateDictionary } from '../server/services/templates/template-dictionary';
import * as community from '../server/services/templates/community';

const original = new URL(process.env.DATABASE_URL || '');
assert(['127.0.0.1', 'localhost'].includes(original.hostname), 'Community smoke requires local PostgreSQL');
const control = new Pool({ connectionString: original.toString() });
const database = 'moge_community_' + Date.now();
const authorWallet = privateKeyToAccount(generatePrivateKey());
const buyerWallet = privateKeyToAccount(generatePrivateKey());
const vipWallet = privateKeyToAccount(generatePrivateKey());

async function main() {
  await control.query('CREATE DATABASE ' + database);
  const url = new URL(original);
  url.pathname = '/' + database;
  process.env.DATABASE_URL = url.toString();
  process.env.DATABASE_SSL = 'false';
  process.env.APP_ORIGIN = 'http://127.0.0.1:3000';
  process.env.ENCRYPTION_KEY = '11'.repeat(32);
  const migrationPool = new Pool({ connectionString: url.toString() });
  await migrate(drizzle(migrationPool), { migrationsFolder: 'server/db/migrations' });
  await migrationPool.end();
  // 空库迁移后两组共享词条都应只有一条启用的「通用」。
  const dictionary = await getTemplateDictionary();
  for (const kind of ['role', 'category']) {
    assert.equal(dictionary.filter((entry) => entry.kind === kind && entry.label === '通用' && entry.active).length, 1);
  }
  await seedThemes();
  const cfg = configSchema.parse({ credits: { initialGrant: 20, maxTemplatePrice: 100 }, quotas: { freeCount: 20, freeMB: 100 } });
  await db().insert(configs).values({ value: cfg, published: true, tested: true });
  const [author] = await db().insert(users).values({ wallet: authorWallet.address.toLowerCase(), nickname: '作者', credits: 0, creditGranted: true }).returning();
  const [buyer] = await db().insert(users).values({ wallet: buyerWallet.address.toLowerCase(), credits: 20, creditGranted: true }).returning();
  const [vip] = await db().insert(users).values({ wallet: vipWallet.address.toLowerCase(), vip: true, credits: 0, creditGranted: true }).returning();
  // 生成稿的系统示例照随首次保存、修订、提审和公开版本完整保留。
  const appearance = { ...createResume('', '').appearance, photo: samplePortraitPath };
  const draft = { name: '清晰表达', description: '社区原创模板', category: '产品', markdown: '# 示例姓名\n\n## 个人简介\n请替换为你的经历。', appearance, price: 10 };
  // 工作台首次保存即包含正文和设计，使用相同请求标识重试保持同一个稿件。
  const initial = { ...draft, appearance: { ...appearance, paperSize: 'a5', templateBaseStyle: 'preset' },
    markdown: [
      draft.markdown,
      formatParallelLayout(['React 18', formatSkillProgress({ label: '性能优化', level: '', value: 92 })]),
      '| 阶段 | 交付 |\n| --- | --- |\n| 验证 | 设计系统 |',
    ].join('\n\n'),
    customAppearance: { ...appearance, css: 'h2 { letter-spacing: 1px; }' } };
  await assert.rejects(community.newSubmission(author, undefined, {
    ...initial, appearance: { ...initial.appearance, photo: 'https://example.com/portrait.jpg' },
  }), /模板图片需嵌入/);
  const requestId = crypto.randomUUID();
  const submission = await community.newSubmission(author, undefined, initial, requestId);
  assert.deepEqual(await community.newSubmission(author, undefined, initial, requestId), submission);
  const created = await community.authorSubmission(author, submission.id);
  assert.equal(created.status, 'draft');
  assert.equal(created.draft.appearance.paperSize, 'a5');
  assert.equal(created.draft.customAppearance?.css, initial.customAppearance.css);
  await assert.rejects(community.authorSubmission(buyer, submission.id), /投稿不存在/);
  // 用仓库里的 JPEG 夹具验证封面随审核修订发布，待审时公众读不到。
  const cover = await readFile('public' + samplePortraitPath);
  // 即使保存请求额外带了 ID，稿件的唯一标识也保持首次创建时的值。
  const saved = await community.saveSubmission(author, submission.id, {
    ...initial, id: crypto.randomUUID(),
  }, created.draftRevision, cover.toString('base64'));
  assert.equal(saved.id, submission.id);
  assert.equal('id' in saved.draft, false);
  assert.equal(saved.hasCover, true);
  assert.equal('coverImage' in saved.draft, false);
  assert.equal(await community.publishedCommunityCover(submission.id, submission.id), null);
  await community.submit(author, submission.id, saved.draftRevision, true);
  assert.equal((await community.authorSubmission(author, submission.id)).status, 'pending');
  assert.equal((await community.discover(null, new URLSearchParams())).rows.length, 0);
  const admin = { ...author, wallet: authorWallet.address.toLowerCase() };
  await community.review(admin, submission.id, saved.draftRevision, true, '');
  const released = await community.authorSubmission(author, submission.id);
  assert.equal(released.publishedRevision, saved.draftRevision);
  assert.equal(released.defaultAppearance?.paperSize, 'a5');
  await assert.rejects(
    community.submit(author, submission.id, saved.draftRevision, true),
    /当前版本已审核通过/,
  );
  const [published] = await db().select().from(communityTemplates).where(eq(communityTemplates.id, submission.id));
  assert(published.publishedVersion);
  const version = published.publishedVersion;
  assert.deepEqual(await community.publishedCommunityCover(submission.id, version), cover);
  // 通过真实路由匿名读取已发布的并排组件，覆盖曾导致整页 503 的自定义围栏。
  const preview = await communityRoute(
    new Request(`http://127.0.0.1:3000/api/community-paper/${submission.id}?version=${version}`),
    ['community', submission.id, 'preview'],
    renderCommunityPreview,
  );
  assert.equal(preview?.status, 200);
  const previewData = await preview!.json();
  assert.equal(previewData.paperSize, 'a5');
  assert.match(previewData.html, /<p>React 18<\/p>/);
  assert.match(previewData.html, /resume-skill[^"]*"/);
  assert.match(previewData.html, /性能优化/);
  assert.match(previewData.html, /<td>设计系统<\/td>/);
  const first = await community.acquire(buyer, submission.id, version, 10, crypto.randomUUID());
  assert(first.id);
  const [afterBuyer] = await db().select().from(users).where(eq(users.id, buyer.id));
  const [afterAuthor] = await db().select().from(users).where(eq(users.id, author.id));
  assert.equal(afterBuyer.credits, 10);
  assert.equal(afterAuthor.credits, 10);
  const repeat = await community.acquire(buyer, submission.id, version, 10, crypto.randomUUID());
  assert(repeat.id && repeat.id !== first.id);
  const [afterRepeat] = await db().select().from(users).where(eq(users.id, author.id));
  assert.equal(afterRepeat.credits, 10);
  const vipResult = await community.acquire(vip, submission.id, version, 10, crypto.randomUUID());
  assert(vipResult.id);
  const [afterVip] = await db().select().from(users).where(eq(users.id, author.id));
  assert.equal(afterVip.credits, 20);
  const unlocks = await db().select().from(templateUnlocks).where(eq(templateUnlocks.templateId, submission.id));
  assert.equal(unlocks.length, 2);
  const discovered = await community.discover(null, new URLSearchParams({ sort: 'total' }));
  assert.equal(discovered.rows[0].uses, 2);
  assert.equal(discovered.rows[0].cover, `/api/platform/community/${submission.id}/cover?version=${version}`);
  const source = await community.templateVersion(submission.id, buyer, version, true);
  assert.equal(source.v.id, version);
  assert.equal(source.v.value.customAppearance, undefined);
  assert.equal(source.v.value.appearance.paperSize, 'a5');
  assert.equal(source.v.value.appearance.photo, samplePortraitPath);
  // 更新稿件可重新提交，待审期间社区仍使用之前通过的版本。
  const update = await community.saveSubmission(author, submission.id, {
    ...draft, name: '清晰表达 · 更新版',
  }, saved.draftRevision);
  await community.submit(author, submission.id, update.draftRevision, true);
  const pendingUpdate = await community.authorSubmission(author, submission.id);
  assert.equal(pendingUpdate.status, 'pending');
  assert.equal(pendingUpdate.publishedRevision, saved.draftRevision);
  assert.equal((await community.discover(null, new URLSearchParams())).rows[0].name, draft.name);
  assert.deepEqual(await community.publishedCommunityCover(submission.id, version), cover);
  await community.setListing(admin, submission.id, false, '测试下架封面');
  assert.equal(await community.publishedCommunityCover(submission.id, version), null);
  console.log('PASS community template review, paid settlement, VIP subsidy, dedupe and popularity');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(async () => {
  await closeDatabase();
  await control.query('DROP DATABASE IF EXISTS ' + database + ' WITH (FORCE)');
  await control.end();
});
