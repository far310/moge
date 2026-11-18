import type P5 from "p5";

export type InkOptions = {
  seed: number;
  strands: number;
  tension: number;
  fold: number;
  time: number;
  dark: boolean;
};

/** Seeded pleats resolve into text rows. The brand mark is never redrawn. */
export function drawInkField(p: P5, options: InkOptions) {
  const { strands, tension, time, dark } = options;
  const fold = Math.max(0, Math.min(1, options.fold));
  const settle = fold * fold * (3 - 2 * fold);
  p.clear();
  p.push();
  p.translate(p.width / 2, p.height / 2);
  const scale = Math.min(p.width / 850, p.height / 630);
  p.scale(scale);
  p.noFill();
  for (let row = 0; row < strands; row++) {
    const v = row / Math.max(1, strands - 1);
    const phase = v * Math.PI * 2;
    const color = p.lerpColor(p.color(45, 130, 247), p.color(150, 92, 246), v);
    color.setAlpha(dark ? 100 + v * 80 : 32 + v * 52);
    p.stroke(color);
    p.strokeWeight(row % 9 === 0 ? 1.5 : 0.7);
    p.beginShape();
    for (let step = 0; step <= 76; step++) {
      const u = step / 76;
      const envelope = Math.sin(u * Math.PI);
      const noise =
        (p.noise(u * 2.6, v * 2.2, time * 0.1) - 0.5) * 70 * tension;
      const x = (u - 0.5) * 740 + Math.sin(phase + u * 3.8) * 44 * envelope;
      const y =
        (v - 0.5) * 290 +
        Math.sin(u * 6.4 + phase * 0.42 + time * 0.16) * 104 * envelope +
        noise;
      const z = Math.cos(u * 5.1 + phase * 0.23) * 68 * envelope;
      // Text rows are grouped into sections, with ragged ends like real prose.
      const line = Math.floor(row / 3);
      const indent = line < 3 ? 0 : 18;
      const width = line % 6 === 5 ? 184 : 278 - (line % 4) * 14;
      const textX = -105 + indent * 0.5 + u * width * 0.72;
      const textY =
        -150 + line * 9.5 + Math.floor(line / 6) * 9 + (row % 3) * 1.4;
      p.vertex(p.lerp(x, textX, settle), p.lerp(y + z, textY, settle));
    }
    p.endShape();
  }
  p.pop();
}
