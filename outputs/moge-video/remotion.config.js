import { Config } from "@remotion/cli/config";

/** 使用 Rspack 打包，并为重复预览保留覆盖输出的行为。 */
Config.setRspack(true);
Config.setVideoImageFormat("jpeg");
Config.setOverwriteOutput(true);
Config.setDefaultPremountInSeconds(2);
