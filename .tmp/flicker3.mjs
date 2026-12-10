/* 量化三种方案在「连续走 12 步」时的雾变化剧烈程度。
   判据：
   - 单帧最大跳变（同一屏幕格相邻帧目标浓度之差，越接近 1 越像硬闪）
   - 每步里跳变 > 0.5 的格次（会被眼睛看成闪一下）
   - 屏幕图案与玩家精灵的对齐误差（fog 的亮心是否偏离屏幕中心） */
import { N, idx } from '../escape-map.js?v=20261210g';
import { VIEW, computeSight, buildVisionMask, centerCam, FogSolar as _x, FOG_PEEK, FOG_SIGHT }
  from '../escape-fog.js?v=20261210g';
