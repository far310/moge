-- 仅替换内置双栏模板原样保留的 PNG 背景声明，保留其他样式和用户改过的背景。
CREATE FUNCTION pg_temp.update_column_decoration(snapshot jsonb, previous text, replacement text)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  field text;
  current_css text;
  next_css text;
BEGIN
  FOREACH field IN ARRAY ARRAY['appearance', 'publishedAppearance', 'customAppearance']
  LOOP
    current_css := snapshot #>> ARRAY[field, 'baseCss'];
    next_css := replace(current_css, previous, replacement);
    IF current_css IS DISTINCT FROM next_css THEN
      snapshot := jsonb_set(snapshot, ARRAY[field, 'baseCss'], to_jsonb(next_css));
    END IF;
  END LOOP;
  RETURN snapshot;
END;
$$;
--> statement-breakpoint
WITH decoration(id, previous, replacement) AS (
  VALUES
    ('image-1-006', $old$  background-image: url("/templates/decorations/1-006.png"), linear-gradient(to bottom, #5694c3 150px, #ffffff 150px);
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto, 100% 100%;$old$, $new$  background-image: linear-gradient(to bottom left, #5694c3 50%, transparent 50%), linear-gradient(to top left, #5694c3 50%, transparent 50%), linear-gradient(#5694c3, #5694c3), linear-gradient(to bottom, #5694c3 150px, #ffffff 150px);
  background-position: left top 150px, left bottom 42px, left bottom, top center;
  background-repeat: no-repeat;
  background-size: 100% 31px, 100% 46px, 100% 42px, 100% 100%;$new$),
    ('image-1-008', $old$  background-image: url("/templates/decorations/1-008.png"), linear-gradient(to right, #3d92e3 calc(100% * var(--resume-left-ratio)), #ffffff calc(100% * var(--resume-left-ratio)));
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto, 100% 100%;$old$, $new$  background-image: radial-gradient(circle at 76.5% 50%, #ba9c63 22px, transparent 22px), radial-gradient(circle at 58% 50%, #e8f2fc 47px, transparent 47px), radial-gradient(circle at 24% 50%, #cee4f8 70px, transparent 70px), linear-gradient(to right, #3d92e3 calc(100% * var(--resume-left-ratio)), #ffffff calc(100% * var(--resume-left-ratio)));
  background-position: left bottom 96px, left bottom 80px, left bottom 73px, top center;
  background-repeat: no-repeat;
  background-size: calc(100% * var(--resume-left-ratio)) 44px, calc(100% * var(--resume-left-ratio)) 94px, calc(100% * var(--resume-left-ratio)) 140px, 100% 100%;$new$),
    ('image-1-011', $old$  background-image: url("/templates/decorations/1-011.png"), linear-gradient(to right, #3a3935 calc(100% * var(--resume-left-ratio)), #ffffff calc(100% * var(--resume-left-ratio)));
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto, 100% 100%;$old$, $new$  background-image: conic-gradient(from 297deg at 50% 100%, #c8eaf8 0deg 126deg, transparent 126deg), linear-gradient(#c8eaf8, #c8eaf8), linear-gradient(to right, #3a3935 calc(100% * var(--resume-left-ratio)), #ffffff calc(100% * var(--resume-left-ratio)));
  background-position: left top 125px, left top 18px, top center;
  background-repeat: no-repeat;
  background-size: min(192px, calc(100% * var(--resume-left-ratio))) 49px, min(192px, calc(100% * var(--resume-left-ratio))) 108px, 100% 100%;$new$),
    ('image-1-019', $old$  background-image: url("/templates/decorations/1-019.png"), linear-gradient(to bottom, #5694c3 150px, #ffffff 150px);
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto, 100% 100%;$old$, $new$  background-image: linear-gradient(to bottom left, #5694c3 50%, transparent 50%), linear-gradient(to top left, #5694c3 50%, transparent 50%), linear-gradient(#5694c3, #5694c3), linear-gradient(to bottom, #5694c3 150px, #ffffff 150px);
  background-position: left top 150px, left bottom 42px, left bottom, top center;
  background-repeat: no-repeat;
  background-size: 100% 44px, 100% 46px, 100% 42px, 100% 100%;$new$),
    ('image-1-028', $old$  background-image: url("/templates/decorations/1-028.png"), linear-gradient(to right, #81a7cc calc(100% * var(--resume-left-ratio)), #fffcf7 calc(100% * var(--resume-left-ratio)));
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto, 100% 100%;$old$, $new$  background-image: linear-gradient(#e0e7ec, #e0e7ec), linear-gradient(#e0e7ec, #e0e7ec), linear-gradient(#e0e7ec, #e0e7ec), linear-gradient(#e0e7ec, #e0e7ec), linear-gradient(to right, #81a7cc calc(100% * var(--resume-left-ratio)), #fffcf7 calc(100% * var(--resume-left-ratio)));
  background-position: center top 14px, center bottom 23px, left 12px top 15px, right 12px top 15px, top center;
  background-repeat: no-repeat;
  background-size: calc(100% - 26px) 2px, calc(100% - 26px) 2px, 2px calc(100% - 39px), 2px calc(100% - 39px), 100% 100%;$new$),
    ('image-1-029', $old$  background-image: url("/templates/decorations/1-029.png"), linear-gradient(to right, #f0f0f0 calc(100% * var(--resume-left-ratio)), #ffffff calc(100% * var(--resume-left-ratio)));
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto, 100% 100%;$old$, $new$  background-image: radial-gradient(circle, transparent 5px, #66a6d9 5px 7px, transparent 7px), radial-gradient(circle, transparent 5px, #66a6d9 5px 7px, transparent 7px), radial-gradient(circle, transparent 5px, #66a6d9 5px 7px, transparent 7px), linear-gradient(#bfdaef, #bfdaef), linear-gradient(#bfdaef, #bfdaef), linear-gradient(#bfdaef, #bfdaef), linear-gradient(#bfdaef, #bfdaef), linear-gradient(to right, #f0f0f0 calc(100% * var(--resume-left-ratio)), #ffffff calc(100% * var(--resume-left-ratio)));
  background-position: right 42px bottom 29px, right 69px bottom 29px, right 96px bottom 29px, center top 14px, center bottom 23px, left 17px top 15px, right 17px top 15px, top center;
  background-repeat: no-repeat;
  background-size: 14px 14px, 14px 14px, 14px 14px, calc(100% - 36px) 2px, calc(100% - 36px) 2px, 2px calc(100% - 39px), 2px calc(100% - 39px), 100% 100%;$new$),
    ('image-1-031', $old$  background-image: url("/templates/decorations/1-031.png");
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto;$old$, $new$  background-image: radial-gradient(circle at center, #b7aa5d 22px, transparent 22px), radial-gradient(circle at center, #e7f9f9 47px, transparent 47px), radial-gradient(circle at center, #ccf2f2 70px, transparent 70px);
  background-position: left 143px bottom 96px, left 81px bottom 80px, left 0px bottom 73px;
  background-repeat: no-repeat;
  background-size: 44px 44px, 94px 94px, 140px 140px;$new$),
    ('image-1-032', $old$  background-image: url("/templates/decorations/1-032.png"), linear-gradient(to right, #f2f2f2 calc(100% * var(--resume-left-ratio)), #ffffff calc(100% * var(--resume-left-ratio)));
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto, 100% 100%;$old$, $new$  background-image: radial-gradient(circle, transparent 5px, #92cedd 5px 7px, transparent 7px), radial-gradient(circle, transparent 5px, #92cedd 5px 7px, transparent 7px), radial-gradient(circle, transparent 5px, #92cedd 5px 7px, transparent 7px), linear-gradient(#d2eaf1, #d2eaf1), linear-gradient(#d2eaf1, #d2eaf1), linear-gradient(#d2eaf1, #d2eaf1), linear-gradient(#d2eaf1, #d2eaf1), linear-gradient(to right, #f2f2f2 calc(100% * var(--resume-left-ratio)), #ffffff calc(100% * var(--resume-left-ratio)));
  background-position: right 42px bottom 29px, right 69px bottom 29px, right 96px bottom 29px, center top 14px, center bottom 23px, left 17px top 15px, right 17px top 15px, top center;
  background-repeat: no-repeat;
  background-size: 14px 14px, 14px 14px, 14px 14px, calc(100% - 36px) 2px, calc(100% - 36px) 2px, 2px calc(100% - 39px), 2px calc(100% - 39px), 100% 100%;$new$),
    ('image-1-036', $old$  background-image: url("/templates/decorations/1-036.png"), linear-gradient(to right, #2e3d50 calc(100% * var(--resume-left-ratio)), #ffffff calc(100% * var(--resume-left-ratio)));
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto, 100% 100%;$old$, $new$  background-image: radial-gradient(circle, transparent 5px, #828b96 5px 7px, transparent 7px), radial-gradient(circle, transparent 5px, #828b96 5px 7px, transparent 7px), radial-gradient(circle, transparent 5px, #828b96 5px 7px, transparent 7px), linear-gradient(#cbced3, #cbced3), linear-gradient(#cbced3, #cbced3), linear-gradient(#cbced3, #cbced3), linear-gradient(#cbced3, #cbced3), linear-gradient(to right, #2e3d50 calc(100% * var(--resume-left-ratio)), #ffffff calc(100% * var(--resume-left-ratio)));
  background-position: right 42px bottom 29px, right 69px bottom 29px, right 96px bottom 29px, center top 14px, center bottom 23px, left 17px top 15px, right 17px top 15px, top center;
  background-repeat: no-repeat;
  background-size: 14px 14px, 14px 14px, 14px 14px, calc(100% - 36px) 2px, calc(100% - 36px) 2px, 2px calc(100% - 39px), 2px calc(100% - 39px), 100% 100%;$new$),
    ('image-1-052', $old$  background-image: url("/templates/decorations/1-052.png"), linear-gradient(to right, #a692ab calc(100% * var(--resume-left-ratio)), #ffffff calc(100% * var(--resume-left-ratio)));
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto, 100% 100%;$old$, $new$  background-image: linear-gradient(to bottom left, #a692ab 50%, transparent 50%), linear-gradient(#a692ab, #a692ab), linear-gradient(to right, #a692ab calc(100% * var(--resume-left-ratio)), #ffffff calc(100% * var(--resume-left-ratio)));
  background-position: left top 143px, left top, top center;
  background-repeat: no-repeat;
  background-size: calc(100% * var(--resume-left-ratio)) 40px, calc(100% * var(--resume-left-ratio)) 143px, 100% 100%;$new$),
    ('image-1-053', $old$  background-image: url("/templates/decorations/1-053.png");
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto;$old$, $new$  background-image: linear-gradient(153deg, transparent 23%, #d5d0ce 23% 77%, transparent 77%), linear-gradient(62deg, transparent 23%, #d5c7b9 23% 77%, transparent 77%), linear-gradient(153deg, transparent 23%, #d5bfa3 23% 77%, transparent 77%), linear-gradient(62deg, transparent 23%, #d6b68e 23% 77%, transparent 77%), linear-gradient(153deg, transparent 23%, #d6ad78 23% 77%, transparent 77%), linear-gradient(#aa958d, #aa958d);
  background-position: right 0px top 0px, right 28px top 21px, right 56px top 0px, right 84px top 21px, right 112px top 0px, left top 5px;
  background-repeat: no-repeat;
  background-size: 68px 45px, 68px 45px, 68px 45px, 68px 45px, 68px 45px, 100% 6px;$new$),
    ('image-1-056', $old$  background-image: url("/templates/decorations/1-056.png"), linear-gradient(to bottom, #2f74b5 150px, #ffffff 150px);
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto, 100% 100%;$old$, $new$  background-image: linear-gradient(to bottom left, #2f74b5 50%, transparent 50%), linear-gradient(to top left, #2f74b5 50%, transparent 50%), linear-gradient(#2f74b5, #2f74b5), linear-gradient(to bottom, #2f74b5 150px, #ffffff 150px);
  background-position: left top 150px, left bottom 42px, left bottom, top center;
  background-repeat: no-repeat;
  background-size: 100% 43px, 100% 46px, 100% 42px, 100% 100%;$new$),
    ('image-1-061', $old$  background-image: url("/templates/decorations/1-061.png"), linear-gradient(to bottom, #40a6d9 150px, #ffffff 150px);
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto, 100% 100%;$old$, $new$  background-image: linear-gradient(#40a6d9, #40a6d9), linear-gradient(#40a6d9, #40a6d9), linear-gradient(#40a6d9, #40a6d9), linear-gradient(to bottom, #40a6d9 150px, #ffffff 150px);
  background-position: left top, center top 16px, left bottom 22px, top center;
  background-repeat: no-repeat;
  background-size: 100% 16px, 28% 16px, 100% 5px, 100% 100%;$new$),
    ('image-1-065', $old$  background-image: url("/templates/decorations/1-065.png");
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto;$old$, $new$  background-image: linear-gradient(#ebf2ef, #ebf2ef), linear-gradient(#ebf2ef, #ebf2ef), linear-gradient(#ebf2ef, #ebf2ef), linear-gradient(#ebf2ef, #ebf2ef);
  background-position: center top 14px, center bottom 23px, left 12px top 15px, right 12px top 15px;
  background-repeat: no-repeat;
  background-size: calc(100% - 26px) 2px, calc(100% - 26px) 2px, 2px calc(100% - 39px), 2px calc(100% - 39px);$new$),
    ('image-1-069', $old$  background-image: url("/templates/decorations/1-069.png"), linear-gradient(to bottom, #ef7c89 150px, #f5f0ea 150px);
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto, 100% 100%;$old$, $new$  background-image: linear-gradient(#f4d3d2, #f4d3d2), linear-gradient(#f4d3d2, #f4d3d2), linear-gradient(#f4d3d2, #f4d3d2), linear-gradient(#f4d3d2, #f4d3d2), linear-gradient(to bottom, #ef7c89 150px, #f5f0ea 150px);
  background-position: center top 14px, center bottom 23px, left 12px top 15px, right 12px top 15px, top center;
  background-repeat: no-repeat;
  background-size: calc(100% - 26px) 2px, calc(100% - 26px) 2px, 2px calc(100% - 39px), 2px calc(100% - 39px), 100% 100%;$new$),
    ('image-1-075', $old$  background-image: url("/templates/decorations/1-075.png"), linear-gradient(to right, #10243f calc(100% * var(--resume-left-ratio)), #ffffff calc(100% * var(--resume-left-ratio)));
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto, 100% 100%;$old$, $new$  background-image: conic-gradient(from 297deg at 50% 100%, #e4f2f6 0deg 126deg, transparent 126deg), linear-gradient(#e4f2f6, #e4f2f6), linear-gradient(to right, #10243f calc(100% * var(--resume-left-ratio)), #ffffff calc(100% * var(--resume-left-ratio)));
  background-position: left top 125px, left top 18px, top center;
  background-repeat: no-repeat;
  background-size: min(192px, calc(100% * var(--resume-left-ratio))) 49px, min(192px, calc(100% * var(--resume-left-ratio))) 108px, 100% 100%;$new$),
    ('image-1-081', $old$  background-image: url("/templates/decorations/1-081.png"), linear-gradient(to bottom, #006cbf 150px, #ffffff 150px);
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto, 100% 100%;$old$, $new$  background-image: radial-gradient(circle, transparent 5px, #66a7d9 5px 7px, transparent 7px), radial-gradient(circle, transparent 5px, #66a7d9 5px 7px, transparent 7px), radial-gradient(circle, transparent 5px, #66a7d9 5px 7px, transparent 7px), linear-gradient(#bfdaef, #bfdaef), linear-gradient(#bfdaef, #bfdaef), linear-gradient(#bfdaef, #bfdaef), linear-gradient(#bfdaef, #bfdaef), linear-gradient(to bottom, #006cbf 150px, #ffffff 150px);
  background-position: right 42px bottom 29px, right 69px bottom 29px, right 96px bottom 29px, center top 14px, center bottom 23px, left 17px top 15px, right 17px top 15px, top center;
  background-repeat: no-repeat;
  background-size: 14px 14px, 14px 14px, 14px 14px, calc(100% - 36px) 2px, calc(100% - 36px) 2px, 2px calc(100% - 39px), 2px calc(100% - 39px), 100% 100%;$new$),
    ('image-1-090', $old$  background-image: url("/templates/decorations/1-090.png"), linear-gradient(to right, #81a7cc calc(100% * var(--resume-left-ratio)), #f0f2ff calc(100% * var(--resume-left-ratio)));
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto, 100% 100%;$old$, $new$  background-image: linear-gradient(#d4dff2, #d4dff2), linear-gradient(#d4dff2, #d4dff2), linear-gradient(#d4dff2, #d4dff2), linear-gradient(#d4dff2, #d4dff2), linear-gradient(to right, #81a7cc calc(100% * var(--resume-left-ratio)), #f0f2ff calc(100% * var(--resume-left-ratio)));
  background-position: center top 14px, center bottom 23px, left 12px top 15px, right 12px top 15px, top center;
  background-repeat: no-repeat;
  background-size: calc(100% - 26px) 2px, calc(100% - 26px) 2px, 2px calc(100% - 39px), 2px calc(100% - 39px), 100% 100%;$new$),
    ('image-1-095', $old$  background-image: url("/templates/decorations/1-095.png");
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto;$old$, $new$  background-image: radial-gradient(circle at 76.5% 50%, #ba985a 22px, transparent 22px), radial-gradient(circle at 58% 50%, #e7f0f8 47px, transparent 47px), radial-gradient(circle at 24% 50%, #cee0f0 70px, transparent 70px);
  background-position: left bottom 96px, left bottom 80px, left bottom 73px;
  background-repeat: no-repeat;
  background-size: calc(100% * var(--resume-left-ratio)) 44px, calc(100% * var(--resume-left-ratio)) 94px, calc(100% * var(--resume-left-ratio)) 140px;$new$),
    ('image-1-098', $old$  background-image: url("/templates/decorations/1-098.png");
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto;$old$, $new$  background-image: linear-gradient(to bottom left, #c1d4d5 50%, transparent 50%), linear-gradient(#c1d4d5, #c1d4d5);
  background-position: left top 143px, left top;
  background-repeat: no-repeat;
  background-size: calc(100% * var(--resume-left-ratio)) 40px, calc(100% * var(--resume-left-ratio)) 143px;$new$),
    ('image-1-106', $old$  background-image: url("/templates/decorations/1-106.png");
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto;$old$, $new$  background-image: radial-gradient(circle, transparent 5px, #d2e87f 5px 7px, transparent 7px), radial-gradient(circle, transparent 5px, #d2e87f 5px 7px, transparent 7px), radial-gradient(circle, transparent 5px, #d2e87f 5px 7px, transparent 7px), linear-gradient(#ecf6ca, #ecf6ca), linear-gradient(#ecf6ca, #ecf6ca), linear-gradient(#ecf6ca, #ecf6ca), linear-gradient(#ecf6ca, #ecf6ca);
  background-position: right 42px bottom 29px, right 69px bottom 29px, right 96px bottom 29px, center top 14px, center bottom 23px, left 17px top 15px, right 17px top 15px;
  background-repeat: no-repeat;
  background-size: 14px 14px, 14px 14px, 14px 14px, calc(100% - 36px) 2px, calc(100% - 36px) 2px, 2px calc(100% - 39px), 2px calc(100% - 39px);$new$),
    ('image-1-112', $old$  background-image: url("/templates/decorations/1-112.png");
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto;$old$, $new$  background-image: linear-gradient(#f2d0d1, #f2d0d1), linear-gradient(#f2d0d1, #f2d0d1), linear-gradient(#f2d0d1, #f2d0d1), linear-gradient(#f2d0d1, #f2d0d1);
  background-position: center top 14px, center bottom 23px, left 12px top 15px, right 12px top 15px;
  background-repeat: no-repeat;
  background-size: calc(100% - 26px) 2px, calc(100% - 26px) 2px, 2px calc(100% - 39px), 2px calc(100% - 39px);$new$),
    ('image-1-117', $old$  background-image: url("/templates/decorations/1-117.png");
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto;$old$, $new$  background-image: radial-gradient(circle, transparent 5px, #68add2 5px 7px, transparent 7px), radial-gradient(circle, transparent 5px, #68add2 5px 7px, transparent 7px), radial-gradient(circle, transparent 5px, #68add2 5px 7px, transparent 7px), linear-gradient(#c0ddec, #c0ddec), linear-gradient(#c0ddec, #c0ddec), linear-gradient(#c0ddec, #c0ddec), linear-gradient(#c0ddec, #c0ddec);
  background-position: right 42px bottom 29px, right 69px bottom 29px, right 96px bottom 29px, center top 14px, center bottom 23px, left 17px top 15px, right 17px top 15px;
  background-repeat: no-repeat;
  background-size: 14px 14px, 14px 14px, 14px 14px, calc(100% - 36px) 2px, calc(100% - 36px) 2px, 2px calc(100% - 39px), 2px calc(100% - 39px);$new$),
    ('image-1-127', $old$  background-image: url("/templates/decorations/1-127.png"), linear-gradient(to right, #ffffff calc(100% * var(--resume-left-ratio)), #676767 calc(100% * var(--resume-left-ratio)));
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto, 100% 100%;$old$, $new$  background-image: radial-gradient(circle, transparent 5px, #cdbdb7 5px 7px, transparent 7px), radial-gradient(circle, transparent 5px, #cdbdb7 5px 7px, transparent 7px), radial-gradient(circle, transparent 5px, #cdbdb7 5px 7px, transparent 7px), linear-gradient(#eae4e1, #eae4e1), linear-gradient(#eae4e1, #eae4e1), linear-gradient(#eae4e1, #eae4e1), linear-gradient(#eae4e1, #eae4e1), linear-gradient(to right, #ffffff calc(100% * var(--resume-left-ratio)), #676767 calc(100% * var(--resume-left-ratio)));
  background-position: right 42px bottom 29px, right 69px bottom 29px, right 96px bottom 29px, center top 14px, center bottom 23px, left 17px top 15px, right 17px top 15px, top center;
  background-repeat: no-repeat;
  background-size: 14px 14px, 14px 14px, 14px 14px, calc(100% - 36px) 2px, calc(100% - 36px) 2px, 2px calc(100% - 39px), 2px calc(100% - 39px), 100% 100%;$new$),
    ('image-1-130', $old$  background-image: url("/templates/decorations/1-130.png"), linear-gradient(to right, #f2f2f2 calc(100% * var(--resume-left-ratio)), #182432 calc(100% * var(--resume-left-ratio)));
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto, 100% 100%;$old$, $new$  background-image: linear-gradient(to bottom left, #233242 50%, transparent 50%), linear-gradient(#233242, #233242), linear-gradient(to right, #f2f2f2 calc(100% * var(--resume-left-ratio)), #182432 calc(100% * var(--resume-left-ratio)));
  background-position: right top 143px, right top, top center;
  background-repeat: no-repeat;
  background-size: calc(100% * (1 - var(--resume-left-ratio))) 40px, calc(100% * (1 - var(--resume-left-ratio))) 143px, 100% 100%;$new$),
    ('image-1-138', $old$  background-image: url("/templates/decorations/1-138.png"), linear-gradient(to right, #585858 calc(100% * var(--resume-left-ratio)), #ffffff calc(100% * var(--resume-left-ratio)));
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto, 100% 100%;$old$, $new$  background-image: linear-gradient(to right, #3cb9bd 0% 25%, #5eb4a2 25% 50%, #80af87 50% 75%, #a2aa6c 75% 100%), linear-gradient(#3cb9bd91, #3cb9bd91), linear-gradient(#5eb4a291, #5eb4a291), linear-gradient(#80af8791, #80af8791), linear-gradient(to right, #585858 calc(100% * var(--resume-left-ratio)), #ffffff calc(100% * var(--resume-left-ratio)));
  background-position: left top 5px, left top 311px, left top 485px, left top 659px, top center;
  background-repeat: no-repeat;
  background-size: 100% 8px, calc(100% * var(--resume-left-ratio)) 8px, calc(100% * var(--resume-left-ratio)) 8px, calc(100% * var(--resume-left-ratio)) 8px, 100% 100%;$new$),
    ('image-1-142', $old$  background-image: url("/templates/decorations/1-142.png"), linear-gradient(to right, #343b43 calc(100% * var(--resume-left-ratio)), #ffffff calc(100% * var(--resume-left-ratio)));
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto, 100% 100%;$old$, $new$  background-image: linear-gradient(to right, #f37578 0% 25%, #f07d6b 25% 50%, #ee865e 50% 75%, #eb8e50 75% 100%), linear-gradient(#f3757891, #f3757891), linear-gradient(#f07d6b91, #f07d6b91), linear-gradient(#ee865e91, #ee865e91), linear-gradient(to right, #343b43 calc(100% * var(--resume-left-ratio)), #ffffff calc(100% * var(--resume-left-ratio)));
  background-position: left top 5px, left top 311px, left top 485px, left top 659px, top center;
  background-repeat: no-repeat;
  background-size: 100% 8px, calc(100% * var(--resume-left-ratio)) 8px, calc(100% * var(--resume-left-ratio)) 8px, calc(100% * var(--resume-left-ratio)) 8px, 100% 100%;$new$),
    ('image-1-149', $old$  background-image: url("/templates/decorations/1-149.png");
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto;$old$, $new$  background-image: linear-gradient(to bottom right, #88bad6 50%, transparent 50%), linear-gradient(to top left, #b8d6e6 50%, transparent 50%);
  background-position: left top, right bottom;
  background-repeat: no-repeat;
  background-size: 128px 94px, 72px 62px;$new$),
    ('image-1-153', $old$  background-image: url("/templates/decorations/1-153.png"), linear-gradient(to bottom, #fdbe00 150px, #ffffff 150px);
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto, 100% 100%;$old$, $new$  background-image: radial-gradient(circle, transparent 5px, #fed866 5px 7px, transparent 7px), radial-gradient(circle, transparent 5px, #fed866 5px 7px, transparent 7px), radial-gradient(circle, transparent 5px, #fed866 5px 7px, transparent 7px), linear-gradient(#feefbf, #feefbf), linear-gradient(#feefbf, #feefbf), linear-gradient(#feefbf, #feefbf), linear-gradient(#feefbf, #feefbf), linear-gradient(to bottom, #fdbe00 150px, #ffffff 150px);
  background-position: right 42px bottom 29px, right 69px bottom 29px, right 96px bottom 29px, center top 14px, center bottom 23px, left 17px top 15px, right 17px top 15px, top center;
  background-repeat: no-repeat;
  background-size: 14px 14px, 14px 14px, 14px 14px, calc(100% - 36px) 2px, calc(100% - 36px) 2px, 2px calc(100% - 39px), 2px calc(100% - 39px), 100% 100%;$new$),
    ('image-1-159', $old$  background-image: url("/templates/decorations/1-159.png"), linear-gradient(to bottom, #dcdadb 150px, #eaedf2 150px);
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto, 100% 100%;$old$, $new$  background-image: radial-gradient(circle at center, #c08432 22px, transparent 22px), radial-gradient(circle at center, #d8d7da 47px, transparent 47px), radial-gradient(circle at center, #c5bfc0 70px, transparent 70px), linear-gradient(to bottom, #dcdadb 150px, #eaedf2 150px);
  background-position: right 147px top 45px, right 85px top 11px, right 0px top -28px, top center;
  background-repeat: no-repeat;
  background-size: 44px 44px, 94px 94px, 140px 140px, 100% 100%;$new$),
    ('image-1-160', $old$  background-image: url("/templates/decorations/1-160.png");
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto;$old$, $new$  background-image: radial-gradient(circle at center, #e39d4f 22px, transparent 22px), radial-gradient(circle at center, #fbf2f2 47px, transparent 47px), radial-gradient(circle at center, #f6e5e4 70px, transparent 70px);
  background-position: left 143px bottom 96px, left 81px bottom 80px, left 0px bottom 73px;
  background-repeat: no-repeat;
  background-size: 44px 44px, 94px 94px, 140px 140px;$new$),
    ('image-1-183', $old$  background-image: url("/templates/decorations/1-183.png");
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto;$old$, $new$  background-image: radial-gradient(circle at center, #c7944b 22px, transparent 22px), radial-gradient(circle at center, #eeeef1 47px, transparent 47px), radial-gradient(circle at center, #dbdce1 70px, transparent 70px);
  background-position: left 143px bottom 96px, left 81px bottom 80px, left 0px bottom 73px;
  background-repeat: no-repeat;
  background-size: 44px 44px, 94px 94px, 140px 140px;$new$),
    ('image-1-197', $old$  background-image: url("/templates/decorations/1-197.png"), linear-gradient(to right, #f2f2f2 calc(100% * var(--resume-left-ratio)), #ffffff calc(100% * var(--resume-left-ratio)));
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto, 100% 100%;$old$, $new$  background-image: linear-gradient(to bottom left, #bee09a 50%, transparent 50%), linear-gradient(#bee09a, #bee09a), linear-gradient(to right, #f2f2f2 calc(100% * var(--resume-left-ratio)), #ffffff calc(100% * var(--resume-left-ratio)));
  background-position: left top 143px, left top, top center;
  background-repeat: no-repeat;
  background-size: calc(100% * var(--resume-left-ratio)) 40px, calc(100% * var(--resume-left-ratio)) 143px, 100% 100%;$new$),
    ('image-1-201', $old$  background-image: url("/templates/decorations/1-201.png");
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto;$old$, $new$  background-image: linear-gradient(#c8c8ca, #c8c8ca), linear-gradient(#c8c8ca, #c8c8ca), linear-gradient(#c8c8ca, #c8c8ca), linear-gradient(#c8c8ca, #c8c8ca);
  background-position: center top 14px, center bottom 23px, left 12px top 15px, right 12px top 15px;
  background-repeat: no-repeat;
  background-size: calc(100% - 26px) 2px, calc(100% - 26px) 2px, 2px calc(100% - 39px), 2px calc(100% - 39px);$new$),
    ('image-1-204', $old$  background-image: url("/templates/decorations/1-204.png"), linear-gradient(to right, #b19b76 calc(100% * var(--resume-left-ratio)), #ffffff calc(100% * var(--resume-left-ratio)));
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto, 100% 100%;$old$, $new$  background-image: linear-gradient(to bottom left, #b19b76 50%, transparent 50%), linear-gradient(#b19b76, #b19b76), linear-gradient(to right, #b19b76 calc(100% * var(--resume-left-ratio)), #ffffff calc(100% * var(--resume-left-ratio)));
  background-position: left top 143px, left top, top center;
  background-repeat: no-repeat;
  background-size: calc(100% * var(--resume-left-ratio)) 40px, calc(100% * var(--resume-left-ratio)) 143px, 100% 100%;$new$),
    ('image-1-207', $old$  background-image: url("/templates/decorations/1-207.png"), linear-gradient(to bottom, #5290bf 150px, #f2f2f2 150px);
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto, 100% 100%;$old$, $new$  background-image: linear-gradient(to bottom left, #5290bf 50%, transparent 50%), linear-gradient(to top left, #5290bf 50%, transparent 50%), linear-gradient(#5290bf, #5290bf), linear-gradient(to bottom, #5290bf 150px, #f2f2f2 150px);
  background-position: left top 150px, left bottom 42px, left bottom, top center;
  background-repeat: no-repeat;
  background-size: 100% 42px, 100% 46px, 100% 42px, 100% 100%;$new$),
    ('image-1-209', $old$  background-image: url("/templates/decorations/1-209.png"), linear-gradient(to bottom, #faba00 150px, #ffffff 150px);
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto, 100% 100%;$old$, $new$  background-image: radial-gradient(circle, transparent 5px, #fcd666 5px 7px, transparent 7px), radial-gradient(circle, transparent 5px, #fcd666 5px 7px, transparent 7px), radial-gradient(circle, transparent 5px, #fcd666 5px 7px, transparent 7px), linear-gradient(#feeebf, #feeebf), linear-gradient(#feeebf, #feeebf), linear-gradient(#feeebf, #feeebf), linear-gradient(#feeebf, #feeebf), linear-gradient(to bottom, #faba00 150px, #ffffff 150px);
  background-position: right 42px bottom 29px, right 69px bottom 29px, right 96px bottom 29px, center top 14px, center bottom 23px, left 17px top 15px, right 17px top 15px, top center;
  background-repeat: no-repeat;
  background-size: 14px 14px, 14px 14px, 14px 14px, calc(100% - 36px) 2px, calc(100% - 36px) 2px, 2px calc(100% - 39px), 2px calc(100% - 39px), 100% 100%;$new$),
    ('image-2-012', $old$  background-image: url("/templates/decorations/2-012.png");
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto;$old$, $new$  background-image: linear-gradient(to top right, #96c0d9 50%, transparent 50%), linear-gradient(to top left, #96c0d9 50%, transparent 50%), linear-gradient(to bottom right, #96c0d9 50%, transparent 50%), linear-gradient(to bottom left, #96c0d9 50%, transparent 50%), linear-gradient(to top right, #96c0d9 50%, transparent 50%), linear-gradient(to top left, #96c0d9 50%, transparent 50%), linear-gradient(to bottom right, #96c0d9 50%, transparent 50%), linear-gradient(to bottom left, #96c0d9 50%, transparent 50%), linear-gradient(to top right, #96c0d9 50%, transparent 50%), linear-gradient(to top left, #96c0d9 50%, transparent 50%), linear-gradient(to bottom right, #96c0d9 50%, transparent 50%), linear-gradient(to bottom left, #96c0d9 50%, transparent 50%), linear-gradient(to top right, #96c0d9 50%, transparent 50%), linear-gradient(to top left, #96c0d9 50%, transparent 50%), linear-gradient(to bottom right, #96c0d9 50%, transparent 50%), linear-gradient(to bottom left, #96c0d9 50%, transparent 50%), linear-gradient(to top right, #96c0d9 50%, transparent 50%), linear-gradient(to top left, #96c0d9 50%, transparent 50%), linear-gradient(to bottom right, #96c0d9 50%, transparent 50%), linear-gradient(to bottom left, #96c0d9 50%, transparent 50%), linear-gradient(#b8d1e1, #b8d1e1);
  background-position: left 20px top calc(16% + -4px), left 12px top calc(16% + -4px), left 20px top calc(16% + 4px), left 12px top calc(16% + 4px), left 20px top calc(34% + -4px), left 12px top calc(34% + -4px), left 20px top calc(34% + 4px), left 12px top calc(34% + 4px), left 20px top calc(53% + -4px), left 12px top calc(53% + -4px), left 20px top calc(53% + 4px), left 12px top calc(53% + 4px), left 20px top calc(72% + -4px), left 12px top calc(72% + -4px), left 20px top calc(72% + 4px), left 12px top calc(72% + 4px), left 20px top calc(90% + -4px), left 12px top calc(90% + -4px), left 20px top calc(90% + 4px), left 12px top calc(90% + 4px), left 19px top calc(100% * 16 / 26);
  background-repeat: no-repeat;
  background-size: 8px 8px, 8px 8px, 8px 8px, 8px 8px, 8px 8px, 8px 8px, 8px 8px, 8px 8px, 8px 8px, 8px 8px, 8px 8px, 8px 8px, 8px 8px, 8px 8px, 8px 8px, 8px 8px, 8px 8px, 8px 8px, 8px 8px, 8px 8px, 2px 74%;$new$),
    ('image-2-017', $old$  background-image: url("/templates/decorations/2-017.png");
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto;$old$, $new$  background-image: conic-gradient(from 297deg at 50% 100%, #c0d0e0 0deg 126deg, transparent 126deg), linear-gradient(#c0d0e0, #c0d0e0);
  background-position: left top 125px, left top 18px;
  background-repeat: no-repeat;
  background-size: min(192px, calc(100% * var(--resume-left-ratio))) 49px, min(192px, calc(100% * var(--resume-left-ratio))) 108px;$new$),
    ('image-2-021', $old$  background-image: url("/templates/decorations/2-021.png"), linear-gradient(to right, #eaeaea calc(100% * var(--resume-left-ratio)), #ffffff calc(100% * var(--resume-left-ratio)));
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto, 100% 100%;$old$, $new$  background-image: conic-gradient(from 297deg at 50% 100%, #caced0 0deg 126deg, transparent 126deg), linear-gradient(#caced0, #caced0), linear-gradient(to right, #eaeaea calc(100% * var(--resume-left-ratio)), #ffffff calc(100% * var(--resume-left-ratio)));
  background-position: left top 125px, left top 18px, top center;
  background-repeat: no-repeat;
  background-size: min(192px, calc(100% * var(--resume-left-ratio))) 49px, min(192px, calc(100% * var(--resume-left-ratio))) 108px, 100% 100%;$new$),
    ('image-3-161', $old$  background-image: url("/templates/decorations/3-161.png");
  background-position: top center;
  background-repeat: no-repeat;
  background-size: 100% auto;$old$, $new$  background-image: linear-gradient(to bottom right, #d0d4da 50%, transparent 50%), linear-gradient(#d0d4da, #d0d4da), linear-gradient(to top left, #8f98a6 50%, transparent 50%);
  background-position: left top 39px, left top, right bottom;
  background-repeat: no-repeat;
  background-size: 100% 106px, 100% 39px, 30% 107px;$new$)
)
UPDATE "moge"."templates" AS template
SET
  draft = pg_temp.update_column_decoration(template.draft, decoration.previous, decoration.replacement),
  published = pg_temp.update_column_decoration(template.published, decoration.previous, decoration.replacement)
FROM decoration
WHERE template.id = decoration.id
  AND (template.draft IS DISTINCT FROM pg_temp.update_column_decoration(template.draft, decoration.previous, decoration.replacement)
    OR template.published IS DISTINCT FROM pg_temp.update_column_decoration(template.published, decoration.previous, decoration.replacement));
--> statement-breakpoint
DROP FUNCTION pg_temp.update_column_decoration(jsonb, text, text);
