/** 单人 HTTP 同步发送的 Yjs 差量、向量及文档世代。 */
export type DocumentSyncRequest = {
  update: string;
  vector: string;
  epoch: number;
};

/** 服务端同步后的更新、向量、世代及协作状态。 */
export type DocumentSyncReply = DocumentSyncRequest & {
  collaborative: boolean;
  revision: number;
};

/** 加入实时协作或建立单人编辑会话所需的连接信息。 */
export type Join = {
  token: string;
  room: string;
  epoch: number;
  readonly: boolean;
  owner: boolean;
  wallet: string;
  url: string;
};
