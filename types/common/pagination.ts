/** 列表接口共享的分页响应格式；行结构由各业务定义。 */
export type Paginated<T> = {
  rows: T[];
  total: number;
  page: number;
  size: number;
};
