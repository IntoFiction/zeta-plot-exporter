# 手写体 Z：沿三段三次贝塞尔中线按粗细曲线生成填充多边形（模拟笔锋），黑底白字。
# 用法：python3 scripts/make_icon.py icons/icon.svg  （16/32px 用 `... out.svg 1.6` 加粗后再 rsvg-convert）
import math, sys
K = float(sys.argv[2]) if len(sys.argv) > 2 else 1  # 小尺寸加粗笔画
def bez(p, t):
    u = 1 - t
    return tuple(u**3*a + 3*u*u*t*b + 3*u*t*t*c + t**3*d for a, b, c, d in zip(*p))
def stroke(p, w0, w1, wmid=None, n=60):
    pts = [bez(p, i / n) for i in range(n + 1)]
    left, right = [], []
    for i, (x, y) in enumerate(pts):
        t = i / n
        w = K * (w0 + (w1 - w0) * t) if wmid is None else (
            w0 + (wmid - w0) * (t / .5) if t < .5 else wmid + (w1 - wmid) * ((t - .5) / .5))
        x2, y2 = pts[min(i + 1, n)]; x1, y1 = pts[max(i - 1, 0)]
        dx, dy = x2 - x1, y2 - y1; l = math.hypot(dx, dy) or 1
        nx, ny = -dy / l * w / 2, dx / l * w / 2
        left.append((x + nx, y + ny)); right.append((x - nx, y - ny))
    poly = left + right[::-1]
    d = "M" + " L".join(f"{x:.2f},{y:.2f}" for x, y in poly) + "Z"
    caps = "".join(f'<circle cx="{x:.2f}" cy="{y:.2f}" r="{w/2:.2f}"/>' for (x, y), w in ((pts[0], K * w0), (pts[-1], K * w1)))
    return f'<path d="{d}"/>' + caps
top  = [(27, 43), (44, 27), (74, 42), (98, 31)]
diag = [(98, 31), (80, 52), (52, 73), (32, 96)]
bot  = [(32, 96), (55, 85), (79, 101), (103, 89)]
bar  = [(50, 66), (60, 63), (70, 64), (80, 61)]
body = (stroke(top, 4, 11, 9) + stroke(diag, 11, 12, 9) + stroke(bot, 12, 3, 10) + stroke(bar, 8, 4))
svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
<rect width="128" height="128" rx="26" fill="#000"/>
<g fill="#fff">{body}</g>
</svg>'''
open(sys.argv[1], "w").write(svg)
