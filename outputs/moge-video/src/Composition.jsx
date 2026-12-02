import {
  AbsoluteFill,
  Audio,
  Easing,
  Img,
  Interactive,
  Sequence,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import captions from "./captions.json";
import "./film.css";

/** 显示本地产品截图或从示例导出的纸面。 */
const Asset = ({ file, className, style }) => (
  <Img src={staticFile(file)} className={className} style={style} />
);

/** 将指定区域的点击提示同步到镜头内的秒数。 */
const Focus = ({ at, x, y, w, h }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <div
      className="focus"
      style={{
        left: x,
        top: y,
        width: w,
        height: h,
        opacity: interpolate(
          frame / fps,
          [at, at + 0.18, at + 1.9, at + 2.3],
          [0, 1, 1, 0],
          { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
        ),
      }}
    />
  );
};

/** 给镜头中的主画面添加轻微入场位移，保留静止阅读时间。 */
const Reveal = ({ className, children }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <div
      className={className}
      style={{
        translate: interpolate(
          frame,
          [0, 0.55 * fps],
          ["0px 22px", "0px 0px"],
          { extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) },
        ),
      }}
    >
      {children}
    </div>
  );
};

/** 用产品标识和域名统一片头、教程和片尾。 */
const Brand = ({ light = false }) => (
  <div className={light ? "brand light" : "brand"}>
    <Asset file="mark.png" />
    <b>墨格</b>
    <span>MOGE</span>
  </div>
);

/** 官网镜头复用实际首屏，并突出进入工作台的按钮。 */
const Home = () => (
  <AbsoluteFill className="scene opener">
    <Brand />
    <Reveal className="opening-copy">
      <Interactive.Div name="片头标题" className="hero-title">
        把经历写成
        <br /> <em>能投的简历</em>
      </Interactive.Div>
      <Interactive.Div name="片头说明" className="hero-sub">
        用墨格制作第一份简历
      </Interactive.Div>
    </Reveal>
    <Reveal className="browser homepage">
      <div className="browser-bar">
        <i />
        <i />
        <i />
        <span>moge.work</span>
      </div>
      <Asset file="home.jpg" />
      <Focus at={6.25} x={91} y={509} w={138} h={44} />
    </Reveal>
  </AbsoluteFill>
);

/** 页眉标记当前操作，给截图和字幕留出独立空间。 */
const StepHeader = ({ number, title }) => (
  <header className="step-head">
    <span className="step-number">{number}</span>
    <h1>{title}</h1>
    <span className="step-site">moge.work</span>
  </header>
);

/** 放大新建简历表单，并提示创建入口。 */
const Create = () => (
  <AbsoluteFill className="scene tutorial create">
    <StepHeader number="01" title="新建简历" />
    <Reveal className="create-copy">
      <Interactive.Div name="起点说明" className="lead">
        选一个起点
      </Interactive.Div>
      <div className="choices">
        <span>平台模板</span>
        <span className="selected">示例内容</span>
        <span>空白简历</span>
      </div>
      <Interactive.Div name="创建说明" className="note">
        填写名称，进入编辑器。
      </Interactive.Div>
    </Reveal>
    <Reveal className="dialog-shot create-dialog">
      <Asset file="create-detail.png" />
      <Focus at={6.15} x={385} y={580} w={204} h={63} />
    </Reveal>
  </AbsoluteFill>
);

/** 展示同一份简历的 Markdown 编辑区与右侧纸面，依次强调示例成果和实时预览。 */
const Edit = () => (
  <AbsoluteFill className="scene tutorial edit">
    <StepHeader number="02" title="编辑内容，实时预览" />
    <Reveal className="editor-frame">
      <Asset file="editor-detail.png" />
      <Focus at={4.1} x={17} y={392} w={715} h={87} />
      <Focus at={7.9} x={803} y={110} w={752} h={516} />
      <Focus at={13.55} x={1454} y={10} w={119} h={40} />
    </Reveal>
  </AbsoluteFill>
);

/** 将真实导出弹窗和实际生成的 PDF 首页并置。 */
const Export = () => (
  <AbsoluteFill className="scene tutorial export">
    <StepHeader number="03" title="导出 PDF" />
    <Reveal className="dialog-shot export-dialog">
      <Asset file="export-detail.png" />
      <Focus at={0.5} x={37} y={145} w={166} h={165} />
      <Focus at={2.5} x={376} y={620} w={159} h={62} />
    </Reveal>
    <Reveal className="export-paper">
      <Asset file="paper.png" />
      <div className="filename">产品设计师简历.pdf</div>
    </Reveal>
  </AbsoluteFill>
);

/** 片尾提供可直接访问的官网地址。 */
const End = () => (
  <AbsoluteFill className="scene end">
    <Brand light />
    <Reveal className="end-copy">
      <Interactive.Div name="片尾标题" className="hero-title">
        下一份简历
        <br />
        从墨格开始
      </Interactive.Div>
      <Interactive.Div name="官网地址" className="address">
        moge.work <span>↗</span>
      </Interactive.Div>
    </Reveal>
    <Reveal className="end-paper">
      <div className="paper-back" />
      <Asset file="paper.png" />
    </Reveal>
  </AbsoluteFill>
);

/** 以实测旁白时长同步字幕，旁白空隙保留无字画面。 */
const Subtitles = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const timeMs = (1000 * frame) / fps;
  const cue = captions.find(
    ({ startMs, endMs }) => timeMs >= startMs && timeMs < endMs,
  );
  return cue ? (
    <div className="subtitle">
      <span>{cue.text}</span>
    </div>
  ) : null;
};

/** 按时间顺序组装镜头、配乐及可逐句替换的旁白。 */
export const MogeTutorial = () => {
  const { fps } = useVideoConfig();
  return (
    <AbsoluteFill>
      <Sequence name="官网" durationInFrames={11 * fps}>
        <Home />
      </Sequence>
      <Sequence name="新建简历" from={11 * fps} durationInFrames={10 * fps}>
        <Create />
      </Sequence>
      <Sequence name="编辑与预览" from={21 * fps} durationInFrames={16.5 * fps}>
        <Edit />
      </Sequence>
      <Sequence name="导出 PDF" from={37.5 * fps} durationInFrames={6.5 * fps}>
        <Export />
      </Sequence>
      <Sequence name="片尾" from={44 * fps} durationInFrames={5 * fps}>
        <End />
      </Sequence>
      <Audio src={staticFile("music.mp3")} volume={0.42} />
      {captions.map((cue, index) => (
        <Sequence
          key={cue.startMs}
          name={cue.text}
          from={Math.round((cue.startMs * fps) / 1000)}
        >
          <Audio src={staticFile("voice/" + (index + 1) + ".mp3")} />
        </Sequence>
      ))}
      <Subtitles />
    </AbsoluteFill>
  );
};
