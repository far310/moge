/** 平台会话和账号页面返回的用户信息。 */
export type AccountUser = {
  id: string;
  wallet: string;
  vip: boolean;
  admin: boolean;
  credits: number;
  creditGranted: boolean;
  nickname: string;
  acquisitionPaused: boolean;
  submissionPaused: boolean;
  restrictionReason: string;
};
