# 사용: python (bpy 설치) tools/blend2obj.py -- <입력.blend> <출력.obj>  → node tools/obj2glb.mjs <출력.obj> assets/guns/<이름>.glb 1 <손잡이 0~1>
#   M249: 손잡이 0.37, PKM: 0.31
# .blend (Pichuliru Ultimate Low Poly Guns) → OBJ+MTL for tools/obj2glb.mjs
# - 팔레트 텍스처 색을 면마다 읽어 색별 재질(Kd, 선형)로 나눔
# - Y 위, 총구 +X 방향으로 맞춤 (단위 m 그대로)
import bpy, bmesh, sys, os
args = sys.argv[sys.argv.index('--') + 1:]
src, out = args[0], args[1]
bpy.ops.wm.open_mainfile(filepath=src)
pal = None
for im in bpy.data.images:
    if 'Palette' in im.name:
        pal = im
W, H = pal.size
px = list(pal.pixels)  # 이미 선형? → colorspace 확인
srgb = pal.colorspace_settings.name.lower().startswith('srgb')

def to_lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

def sample(u, v):
    x = min(W - 1, max(0, int(u % 1.0 * W)))
    y = min(H - 1, max(0, int(v % 1.0 * H)))
    i = (y * W + x) * 4
    r, g, b = px[i], px[i + 1], px[i + 2]
    # bpy 의 pixels 는 파일 값 그대로(sRGB 이미지면 sRGB) → 선형으로
    if srgb:
        r, g, b = to_lin(r), to_lin(g), to_lin(b)
    return tame((r, g, b))

# 이 팩의 색은 Quaternius 총보다 훨씬 밝고 진하다. 게임은 총 색을 2.4배 밝게 그리므로
# 같은 범위(대략 0.015~0.12)로 눌러 준다: 밝은 색은 압축, 채도 30% 낮춤, 아주 어두운 색은 살짝 올림
def tame(c):
    m = max(c) or 1e-6
    t = m if m <= 0.1 else 0.1 + (m - 0.1) * 0.3
    c = [x * t / m for x in c]
    gray = sum(c) / 3
    c = [gray + (x - gray) * 0.7 for x in c]
    return tuple(round(x * 0.85 + 0.012, 4) for x in c)

dg = bpy.context.evaluated_depsgraph_get()
V, F = [], []  # F: (색, [정점 번호])
for o in bpy.data.objects:
    if o.type != 'MESH':
        continue
    eo = o.evaluated_get(dg)
    me = eo.to_mesh()
    me.transform(o.matrix_world)
    uv = me.uv_layers.active.data if me.uv_layers.active else None
    base = len(V)
    for v in me.vertices:
        V.append(tuple(v.co))
    for p in me.polygons:
        if uv:
            us = [uv[li].uv for li in p.loop_indices]
            u = sum(a[0] for a in us) / len(us); vv = sum(a[1] for a in us) / len(us)
            col = sample(u, vv)
        else:
            col = (0.05, 0.05, 0.05)
        F.append((col, [base + i for i in p.vertices]))
    eo.to_mesh_clear()

# 축: 가장 긴 축 = 길이, 블렌더 Z = 위
xs = [v[0] for v in V]; ys = [v[1] for v in V]
ax = 0 if (max(xs) - min(xs)) >= (max(ys) - min(ys)) else 1
L0, L1 = min(v[ax] for v in V), max(v[ax] for v in V)
L = L1 - L0
def zext(sel):
    zz = [v[2] for v in sel]
    return max(zz) - min(zz) if zz else 0
lo_end = [v for v in V if v[ax] < L0 + L * 0.06]
hi_end = [v for v in V if v[ax] > L1 - L * 0.06]
muzzle_hi = zext(hi_end) < zext(lo_end)  # 총구 쪽 끝이 더 가늘다
print('axis', 'XY'[ax], 'muzzle at', '+' if muzzle_hi else '-', 'len %.3f' % L)
sgn = 1 if muzzle_hi else -1
def conv(v):
    # 길이축 → OBJ X(총구 +), 블렌더 Z → OBJ Y, 나머지 → OBJ Z (오른손 좌표 유지)
    side = v[1] if ax == 0 else v[0]
    sideSign = 1 if ax == 1 else -1
    return (v[ax] * sgn, v[2], side * sideSign * sgn)

cols = {}
for c, _ in F:
    cols.setdefault(c, 'c%d' % len(cols))
name = os.path.splitext(os.path.basename(out))[0]
with open(out[:-4] + '.mtl', 'w') as m:
    for c, n in cols.items():
        m.write('newmtl %s\nKd %f %f %f\n\n' % (n, *c))
with open(out, 'w') as f:
    f.write('mtllib %s.mtl\n' % name)
    for v in V:
        f.write('v %f %f %f\n' % conv(v))
    by = {}
    for c, idx in F:
        by.setdefault(c, []).append(idx)
    for c, faces in by.items():
        f.write('usemtl %s\n' % cols[c])
        for idx in faces:
            f.write('f ' + ' '.join(str(i + 1) for i in idx) + '\n')
print('verts', len(V), 'faces', len(F), 'colors', len(cols), 'srgb', srgb)
