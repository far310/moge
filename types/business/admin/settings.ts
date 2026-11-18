import type { z } from "zod";
import type {
  configSchema,
  paymentSchema,
} from "@/features/admin/settings/schema";

/** 管理后台与服务端共享的完整配置，以运行时校验规则为准。 */
export type PlatformConfig = z.infer<typeof configSchema>;

/** 支付服务使用的已校验配置。 */
export type Payment = z.infer<typeof paymentSchema>;
