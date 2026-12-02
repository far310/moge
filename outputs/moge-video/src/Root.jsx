import { Composition } from "remotion";
import { MogeTutorial } from "./Composition";

/** 注册时长 49 秒的横屏成片，输出每秒 30 帧。 */
export const RemotionRoot = () => (
  <Composition
    id="MogeTutorial"
    component={MogeTutorial}
    durationInFrames={1470}
    fps={30}
    width={1920}
    height={1080}
  />
);
