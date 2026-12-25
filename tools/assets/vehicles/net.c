/**
 * Solids to triangles: a surface net on a sparse grid, pulled onto the true surface. A solid is a tape of operations
 * (tape.mjs). For every box of space the tape is run once on intervals, which tells whether the surface can pass there and
 * leaves a much shorter tape for the points inside.
 *   net mesh <tapes> <in> <out>   in: { solid, h, bounds[6] }...;   out: per job { vertices, triangles }, positions, normals, indices
 *   net wear <tapes> <in> <out>   in: { solid, n }, positions, normals...;   out: { openness, edge, hollow } per point
 *   net drop <tapes> <in> <out>   in: the same, with directions for normals;   out: where each ray lands, and the normal there
 */
#include <math.h>
#include <pthread.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

enum { CONST, X, Y, Z, ADD, ADDK, SUB, KSUB, MUL, MULK, SQUARE, MIN, MINK, MAX, MAXK, ABS, SQRT, FLOOR, LESS, ATMOST, PICK };
typedef struct { int32_t op, a, b, c; float k; } Op;
typedef struct { Op *ops; int n; } Tape;

#define B 8
#define N 729
#define LANE 736
#define THREADS 8

typedef struct { float *a; size_t n, cap; } Floats;
typedef struct { int32_t *a; size_t n, cap; } Ints;
#define PUSH(l, v) do { if ((l).n == (l).cap) { (l).cap = (l).cap ? (l).cap * 2 : 4096; (l).a = realloc((l).a, (l).cap * sizeof *(l).a); } (l).a[(l).n++] = (v); } while (0)

static int most;
static _Thread_local float *LO, *HI, *POOL;
static _Thread_local int32_t *REF, *LAST, *SLOT, *FREE;
static void scratch(int on) {
  if (!on) { free(LO); free(HI); free(REF); free(LAST); free(SLOT); free(FREE); free(POOL); return; }
  LO = malloc(most * 4); HI = malloc(most * 4); REF = malloc(most * 4); LAST = malloc(most * 4); SLOT = malloc(most * 4); FREE = malloc(most * 4);
  POOL = malloc((size_t)most * LANE * 4);
}

static float lesser(float a, float b) { return a < b ? a : b; }
static float larger(float a, float b) { return a > b ? a : b; }
static int arity(int op) { return op < ADD ? 0 : op == PICK ? 3 : op == ADD || op == SUB || op == MUL || op == MIN || op == MAX || op == LESS || op == ATMOST ? 2 : 1; }

/** Runs `t` on a box, writes what is left of it for points inside to `s`. */
static void prune(const Tape *t, const float *box, Tape *s, float *lo, float *hi) {
  int n = 0;
  for (int i = 0; i < t->n; i++) {
    Op o = t->ops[i];
    const int A = arity(o.op) > 0 ? REF[o.a] : 0, C = arity(o.op) > 1 ? REF[o.b] : 0;
    const float al = LO[A], ah = HI[A], bl = LO[C], bh = HI[C], k = o.k;
    float l, h;
    int same = -1;
    switch (o.op) {
      case CONST: l = h = k; break;
      case X: case Y: case Z: l = box[o.op - X]; h = box[o.op - X + 3]; break;
      case ADD: l = al + bl; h = ah + bh; break;
      case ADDK: l = al + k; h = ah + k; break;
      case SUB: l = al - bh; h = ah - bl; break;
      case KSUB: l = k - ah; h = k - al; break;
      case MUL: { float p = al * bl, q = al * bh, r = ah * bl, u = ah * bh; l = lesser(lesser(p, q), lesser(r, u)); h = larger(larger(p, q), larger(r, u)); break; }
      case MULK: l = lesser(al * k, ah * k); h = larger(al * k, ah * k); break;
      case SQUARE: { float p = al * al, q = ah * ah; h = larger(p, q); l = al < 0 && ah > 0 ? 0 : lesser(p, q); break; }
      case MIN: l = lesser(al, bl); h = lesser(ah, bh); if (ah <= bl) same = A; else if (bh <= al) same = C; break;
      case MINK: l = lesser(al, k); h = lesser(ah, k); if (ah <= k) same = A; break;
      case MAX: l = larger(al, bl); h = larger(ah, bh); if (al >= bh) same = A; else if (bl >= ah) same = C; break;
      case MAXK: l = larger(al, k); h = larger(ah, k); if (al >= k) same = A; break;
      case ABS: l = al < 0 && ah > 0 ? 0 : lesser(fabsf(al), fabsf(ah)); h = larger(fabsf(al), fabsf(ah)); if (al >= 0) same = A; break;
      case SQRT: l = sqrtf(larger(al, 0)); h = sqrtf(larger(ah, 0)); break;
      case FLOOR: l = floorf(al); h = floorf(ah); break;
      case LESS: l = ah < bl; h = al < bh; break;
      case ATMOST: l = ah <= bl; h = al <= bh; break;
      default: {
        int E = REF[o.c];
        if (al > 0.5f) same = C; else if (ah < 0.5f) same = E;
        l = lesser(bl, LO[E]); h = larger(bh, HI[E]);
        o.c = E;
      }
    }
    if (same >= 0) { REF[i] = same; continue; }
    if (l == h) o = (Op){CONST, 0, 0, 0, l};
    else { o.a = A; o.b = C; }
    // LO and HI are indexed by the new tape: entries up to n are final.
    LO[n] = l; HI[n] = h; s->ops[n] = o; REF[i] = n++;
  }
  const int end = REF[t->n - 1];
  *lo = LO[end]; *hi = HI[end];
  memset(LAST, 0, (size_t)(end + 1) * 4);
  LAST[end] = 1;
  for (int i = end; i >= 0; i--) if (LAST[i]) { Op *o = s->ops + i; int m = arity(o->op); if (m > 0) LAST[o->a] = 1; if (m > 1) LAST[o->b] = 1; if (m > 2) LAST[o->c] = 1; }
  int kept = 0;
  for (int i = 0; i <= end; i++) if (LAST[i]) { Op o = s->ops[i]; int m = arity(o.op); if (m > 0) o.a = REF[o.a]; if (m > 1) o.b = REF[o.b]; if (m > 2) o.c = REF[o.c]; s->ops[kept] = o; REF[i] = kept++; }
  s->n = kept;
}

static _Thread_local const float *P[3];
/** Runs a tape on up to LANE points. */
static void run(const Tape *t, float *restrict out, int n) {
  int slots = 0, spare = 0;
  for (int i = 0; i < t->n; i++) LAST[i] = -1;
  for (int i = 0; i < t->n; i++) { const Op *o = t->ops + i; int m = arity(o->op); if (m > 0) LAST[o->a] = i; if (m > 1) LAST[o->b] = i; if (m > 2) LAST[o->c] = i; }
  for (int i = 0; i < t->n; i++) {
    const Op *o = t->ops + i;
    const int m = arity(o->op), s = spare ? FREE[--spare] : slots++;
    SLOT[i] = s;
    float *restrict d = POOL + (size_t)s * LANE;
    const float *a = m > 0 ? POOL + (size_t)SLOT[o->a] * LANE : 0, *b = m > 1 ? POOL + (size_t)SLOT[o->b] * LANE : 0, k = o->k;
#define EACH(e) for (int q = 0; q < n; q++) d[q] = e; break
    switch (o->op) {
      case CONST: EACH(k);
      case X: case Y: case Z: memcpy(d, P[o->op - X], (size_t)n * 4); break;
      case ADD: EACH(a[q] + b[q]);
      case ADDK: EACH(a[q] + k);
      case SUB: EACH(a[q] - b[q]);
      case KSUB: EACH(k - a[q]);
      case MUL: EACH(a[q] * b[q]);
      case MULK: EACH(a[q] * k);
      case SQUARE: EACH(a[q] * a[q]);
      case MIN: EACH(a[q] < b[q] ? a[q] : b[q]);
      case MINK: EACH(a[q] < k ? a[q] : k);
      case MAX: EACH(a[q] > b[q] ? a[q] : b[q]);
      case MAXK: EACH(a[q] > k ? a[q] : k);
      case ABS: EACH(fabsf(a[q]));
      case SQRT: EACH(sqrtf(a[q] > 0 ? a[q] : 0));
      case FLOOR: EACH(floorf(a[q]));
      case LESS: EACH(a[q] < b[q] ? 1.f : 0.f);
      case ATMOST: EACH(a[q] <= b[q] ? 1.f : 0.f);
      default: { const float *c = POOL + (size_t)SLOT[o->c] * LANE; EACH(a[q] > 0.5f ? b[q] : c[q]); }
    }
    if (m > 0 && LAST[o->a] == i) { LAST[o->a] = -2; FREE[spare++] = SLOT[o->a]; }
    if (m > 1 && LAST[o->b] == i) { LAST[o->b] = -2; FREE[spare++] = SLOT[o->b]; }
    if (m > 2 && LAST[o->c] == i) { LAST[o->c] = -2; FREE[spare++] = SLOT[o->c]; }
  }
  memcpy(out, POOL + (size_t)SLOT[t->n - 1] * LANE, (size_t)n * 4);
}

/** Tetrahedral gradient around up to LANE points; `d` receives the mean distance. */
static void slope(const Tape *t, const float *p, int n, float e, float *g, float *d) {
  static const float S[4][3] = {{1, -1, -1}, {-1, -1, 1}, {-1, 1, -1}, {1, 1, 1}};
  float x[LANE], y[LANE], z[LANE], v[4][LANE];
  P[0] = x; P[1] = y; P[2] = z;
  for (int s = 0; s < 4; s++) {
    for (int k = 0; k < n; k++) { x[k] = p[k * 3] + S[s][0] * e; y[k] = p[k * 3 + 1] + S[s][1] * e; z[k] = p[k * 3 + 2] + S[s][2] * e; }
    run(t, v[s], n);
  }
  for (int k = 0; k < n; k++) {
    for (int c = 0; c < 3; c++) g[k * 3 + c] = (S[0][c] * v[0][k] + S[1][c] * v[1][k] + S[2][c] * v[2][k] + S[3][c] * v[3][k]) / (4 * e);
    d[k] = (v[0][k] + v[1][k] + v[2][k] + v[3][k]) / 4;
  }
}

static float bound(float v, float a, float r) { return v < a - r ? a - r : v > a + r ? a + r : v; }

/** One thread's share of a job: every THREADSth outer box. */
typedef struct {
  const Tape *whole;
  float h;
  int id, *lo, *n;
  int32_t *where;
  int8_t *owner;
  Ints ids, cross;
  Floats p, g;
} Share;

static void *cut(void *arg) {
  Share *S = arg;
  const float h = S->h, side = B * h;
  const int Q = 4, *lo = S->lo, *n = S->n;
  scratch(1);
  Tape big = {malloc(sizeof(Op) * most), 0}, small = {malloc(sizeof(Op) * most), 0};
  static const int OFF[8] = {0, 1, 9, 10, 81, 82, 90, 91};
  static const int E[12][2] = {{0, 1}, {2, 3}, {4, 5}, {6, 7}, {0, 2}, {1, 3}, {4, 6}, {5, 7}, {0, 4}, {1, 5}, {2, 6}, {3, 7}};
  float x[LANE], y[LANE], z[LANE], d[LANE], at[LANE * 3], from[LANE * 3], grad[LANE * 3], dist[LANE];
  int turn = 0;
  for (int K = 0; K < n[2]; K += Q) for (int J = 0; J < n[1]; J += Q) for (int I = 0; I < n[0]; I += Q) {
    if (turn++ % THREADS != S->id) continue;
    float a, b;
    const float outer[6] = {(lo[0] + I) * side - h, (lo[1] + J) * side - h, (lo[2] + K) * side - h, (lo[0] + I + Q) * side + h, (lo[1] + J + Q) * side + h, (lo[2] + K + Q) * side + h};
    prune(S->whole, outer, &big, &a, &b);
    if (a > 1e-5f || b < -1e-5f) continue;
    for (int c = 0; c < Q * Q * Q; c++) {
      const int bi = I + c % Q, bj = J + c / Q % Q, bk = K + c / (Q * Q);
      if (bi >= n[0] || bj >= n[1] || bk >= n[2]) continue;
      const int o[3] = {(lo[0] + bi) * B, (lo[1] + bj) * B, (lo[2] + bk) * B};
      const float inner[6] = {o[0] * h - h, o[1] * h - h, o[2] * h - h, o[0] * h + side + h, o[1] * h + side + h, o[2] * h + side + h};
      prune(&big, inner, &small, &a, &b);
      if (a > 1e-5f || b < -1e-5f) continue;
      for (int k = 0, q = 0; k < 9; k++) for (int j = 0; j < 9; j++) for (int i = 0; i < 9; i++, q++) { x[q] = (o[0] + i) * h; y[q] = (o[1] + j) * h; z[q] = (o[2] + k) * h; }
      P[0] = x; P[1] = y; P[2] = z;
      run(&small, d, N);
      int in = 0;
      for (int q = 0; q < N; q++) in += d[q] < 0;
      if (!in || in == N) continue;
      const size_t block = bi + (size_t)n[0] * (bj + (size_t)n[1] * bk), first = S->p.n / 3;
      S->where[block] = (int32_t)S->ids.n;
      S->owner[block] = (int8_t)S->id;
      int m = 0;
      for (int k = 0; k < B; k++) for (int j = 0; j < B; j++) for (int i = 0; i < B; i++) {
        const int q = i + 9 * j + 81 * k, own = d[q] < 0;
        int mask = 0;
        for (int v = 0; v < 8; v++) mask |= (d[q + OFF[v]] < 0) << v;
        static const int STEP[3] = {1, 9, 81};
        for (int v = 0; v < 3; v++) if (own != (d[q + STEP[v]] < 0)) { PUSH(S->cross, v | own << 2); PUSH(S->cross, o[0] + i); PUSH(S->cross, o[1] + j); PUSH(S->cross, o[2] + k); }
        if (mask == 0 || mask == 255) { PUSH(S->ids, -1); continue; }
        float s[3] = {0};
        int cuts = 0;
        for (int e = 0; e < 12; e++) {
          const int u = E[e][0], w = E[e][1];
          const float du = d[q + OFF[u]], dw = d[q + OFF[w]];
          if ((du < 0) == (dw < 0)) continue;
          const float t = du / (du - dw);
          for (int v = 0; v < 3; v++) s[v] += (u >> v & 1) + ((w >> v & 1) - (u >> v & 1)) * t;
          cuts++;
        }
        PUSH(S->ids, (int32_t)(first + m));
        at[m * 3] = (o[0] + i + s[0] / cuts) * h; at[m * 3 + 1] = (o[1] + j + s[1] / cuts) * h; at[m * 3 + 2] = (o[2] + k + s[2] / cuts) * h;
        m++;
      }
      memcpy(from, at, (size_t)m * 12);
      for (int it = 0; it < 3; it++) {
        slope(&small, at, m, h * 0.12f, grad, dist);
        for (int i = 0; i < m; i++) {
          const float *G = grad + i * 3, s = dist[i] / larger(0.25f, G[0] * G[0] + G[1] * G[1] + G[2] * G[2]);
          for (int v = 0; v < 3; v++) at[i * 3 + v] = bound(at[i * 3 + v] - G[v] * s, from[i * 3 + v], h * 0.7f);
        }
      }
      slope(&small, at, m, lesser(h * 0.2f, 0.001f), grad, dist);
      for (int i = 0; i < m; i++) {
        const float *G = grad + i * 3, l = sqrtf(G[0] * G[0] + G[1] * G[1] + G[2] * G[2]) + 1e-9f;
        for (int v = 0; v < 3; v++) { PUSH(S->p, at[i * 3 + v]); PUSH(S->g, G[v] / l); }
      }
    }
  }
  free(big.ops); free(small.ops);
  scratch(0);
  return 0;
}

static void mesh(const Tape *whole, float h, const float *box, FILE *out) {
  const float side = B * h;
  int lo[3], n[3];
  for (int c = 0; c < 3; c++) { lo[c] = (int)floorf(box[c] / side) - 1; n[c] = (int)floorf(box[c + 3] / side) + 2 - lo[c]; }
  const size_t blocks = (size_t)n[0] * n[1] * n[2];
  int32_t *where = malloc(blocks * 4);
  int8_t *owner = calloc(blocks, 1);
  memset(where, -1, blocks * 4);
  Share share[THREADS];
  pthread_t thread[THREADS];
  pthread_attr_t attr;
  pthread_attr_init(&attr);
  pthread_attr_setstacksize(&attr, 8 << 20);
  for (int i = 0; i < THREADS; i++) { share[i] = (Share){.whole = whole, .h = h, .id = i, .lo = lo, .n = n, .where = where, .owner = owner}; pthread_create(thread + i, &attr, cut, share + i); }
  int32_t base[THREADS + 1] = {0};
  for (int i = 0; i < THREADS; i++) { pthread_join(thread[i], 0); base[i + 1] = base[i] + (int32_t)(share[i].p.n / 3); }
  float *p = malloc((size_t)base[THREADS] * 12 + 4), *g = malloc((size_t)base[THREADS] * 12 + 4);
  for (int i = 0; i < THREADS; i++) if (share[i].p.n) { memcpy(p + (size_t)base[i] * 3, share[i].p.a, share[i].p.n * 4); memcpy(g + (size_t)base[i] * 3, share[i].g.a, share[i].g.n * 4); }

  Ints index = {0};
  static const int AROUND[3][4][3] = {{{0, -1, -1}, {0, 0, -1}, {0, 0, 0}, {0, -1, 0}}, {{-1, 0, -1}, {-1, 0, 0}, {0, 0, 0}, {0, 0, -1}}, {{-1, -1, 0}, {0, -1, 0}, {0, 0, 0}, {-1, 0, 0}}};
  for (int s = 0; s < THREADS; s++) for (size_t q = 0; q < share[s].cross.n; q += 4) {
    const int32_t *cross = share[s].cross.a + q;
    const int axis = cross[0] & 3, own = cross[0] >> 2;
    int v[4], ok = 1;
    for (int c = 0; c < 4 && ok; c++) {
      int cell[3], bl[3];
      for (int a = 0; a < 3; a++) { cell[a] = cross[1 + a] + AROUND[axis][c][a]; bl[a] = (cell[a] >> 3) - lo[a]; if (bl[a] < 0 || bl[a] >= n[a]) ok = 0; }
      if (!ok) break;
      const size_t block = bl[0] + (size_t)n[0] * (bl[1] + (size_t)n[1] * bl[2]);
      const int32_t w = where[block], o = owner[block];
      v[c] = w < 0 ? -1 : share[o].ids.a[w + (cell[0] & 7) + 8 * (cell[1] & 7) + 64 * (cell[2] & 7)];
      if (v[c] < 0) ok = 0;
      else v[c] += base[o];
    }
    if (!ok) continue;
    if (!own) { const int t = v[1]; v[1] = v[3]; v[3] = t; }
    float a = 0, b = 0;
    for (int c = 0; c < 3; c++) { const float s = p[v[0] * 3 + c] - p[v[2] * 3 + c], t = p[v[1] * 3 + c] - p[v[3] * 3 + c]; a += s * s; b += t * t; }
    static const int T[2][6] = {{0, 1, 2, 0, 2, 3}, {1, 2, 3, 1, 3, 0}};
    for (int c = 0; c < 6; c++) PUSH(index, v[T[a > b][c]]);
  }
  const uint32_t head[2] = {(uint32_t)base[THREADS], (uint32_t)(index.n / 3)};
  fwrite(head, 4, 2, out);
  fwrite(p, 12, base[THREADS], out);
  fwrite(g, 12, base[THREADS], out);
  fwrite(index.a, 4, index.n, out);
  for (int i = 0; i < THREADS; i++) { free(share[i].ids.a); free(share[i].cross.a); free(share[i].p.a); free(share[i].g.a); }
  free(where); free(owner); free(p); free(g); free(index.a);
}

/** Points `id`, `id` + THREADS, … in groups. */
typedef struct { const Tape *whole; int count, id; const float *p, *n; float *out; } Worn;

static void *wear(void *arg) {
  const Worn *W = arg;
  enum { DIRS = 7, TAPS = 4, AROUND = 6, ALL = DIRS * TAPS + 2 + AROUND, GROUP = LANE / ALL };
  static const float T[TAPS] = {0.02f, 0.07f, 0.2f, 0.5f};
  static const float DEEP = 0.007f, HIGH = 0.012f;
  float at[3][LANE], d[LANE];
  scratch(1);
  Tape near = {malloc(sizeof(Op) * most), 0};
  for (int i = W->id * GROUP; i < W->count; i += GROUP * THREADS) {
    const int m = W->count - i < GROUP ? W->count - i : GROUP;
    int q = 0;
    for (int j = i; j < i + m; j++) {
      const float *O = W->p + j * 3, *M = W->n + j * 3;
      float t[3] = {1, 0, 0}, b[3];
      if (fabsf(M[1]) < 0.9f) { const float l = sqrtf(M[0] * M[0] + M[2] * M[2]) + 1e-9f; t[0] = M[2] / l; t[2] = -M[0] / l; }
      b[0] = M[1] * t[2] - M[2] * t[1]; b[1] = M[2] * t[0] - M[0] * t[2]; b[2] = M[0] * t[1] - M[1] * t[0];
      for (int k = 0; k < DIRS; k++) {
        const float a = k * 6.2831853f / (DIRS - 1), c = k ? cosf(a) * 0.82f : 0, s = k ? sinf(a) * 0.82f : 0, o = k ? 0.57f : 1;
        for (int e = 0; e < TAPS; e++, q++) for (int v = 0; v < 3; v++) at[v][q] = O[v] + (M[v] * o + t[v] * c + b[v] * s) * T[e];
      }
      for (int v = 0; v < 3; v++) { at[v][q] = O[v] - M[v] * DEEP; at[v][q + 1] = O[v] + M[v] * HIGH; }
      q += 2;
      for (int k = 0; k < AROUND; k++, q++) for (int v = 0; v < 3; v++) at[v][q] = O[v] + (t[v] * cosf(k * 1.0471976f) + b[v] * sinf(k * 1.0471976f)) * DEEP;
    }
    float box[6], lo, hi;
    for (int v = 0; v < 3; v++) { box[v] = 1e9f; box[v + 3] = -1e9f; for (int k = 0; k < q; k++) { box[v] = lesser(box[v], at[v][k]); box[v + 3] = larger(box[v + 3], at[v][k]); } }
    prune(W->whole, box, &near, &lo, &hi);
    for (int v = 0; v < 3; v++) P[v] = at[v];
    run(&near, d, q);
    for (int j = 0; j < m; j++) {
      const float *D = d + j * ALL;
      float shut = 0, all = 0, *r = W->out + (i + j) * 3;
      for (int k = 0; k < DIRS; k++) {
        const float w = k ? 1 : 1.6f;
        all += w;
        for (int e = 0; e < TAPS; e++) shut += w * larger(0, 1 - D[k * TAPS + e] / (T[e] * 0.62f)) / TAPS;
      }
      r[0] = larger(0.03f, 1 - lesser(1, shut / all * 1.15f));
      // Shallow underneath and falling away around: thin sheet alone is no edge.
      float falls = 0;
      for (int k = 0; k < AROUND; k++) falls += larger(0, D[DIRS * TAPS + 2 + k]) / DEEP;
      // Still outside underneath: something that is not part of the solid.
      r[1] = D[DIRS * TAPS] > DEEP * 0.6f ? 0 : lesser(1, larger(0, lesser(1 + D[DIRS * TAPS] / DEEP, falls)));
      r[2] = lesser(1, larger(0, 1 - D[DIRS * TAPS + 1] / HIGH));
    }
  }
  free(near.ops);
  scratch(0);
  return 0;
}

static void drop(const Tape *t, int count, float *p, const float *dir, float *g) {
  float x[LANE], y[LANE], z[LANE], d[LANE];
  for (int i = 0; i < count; i += LANE) {
    const int m = count - i < LANE ? count - i : LANE;
    float *at = p + i * 3;
    for (int s = 0; s < 80; s++) {
      for (int k = 0; k < m; k++) { x[k] = at[k * 3]; y[k] = at[k * 3 + 1]; z[k] = at[k * 3 + 2]; }
      P[0] = x; P[1] = y; P[2] = z;
      run(t, d, m);
      for (int k = 0; k < m; k++) if (d[k] > 2e-4f) for (int c = 0; c < 3; c++) at[k * 3 + c] += dir[(i + k) * 3 + c] * d[k] * 0.9f;
    }
    slope(t, at, m, 0.004f, g + i * 3, d);
  }
}

int main(int argc, char **argv) {
  if (argc < 5) return 1;
  FILE *tapes = fopen(argv[2], "rb"), *in = fopen(argv[3], "rb"), *out = fopen(argv[4], "wb");
  int32_t count, length;
  if (!tapes || !in || !out || fread(&count, 4, 1, tapes) != 1) return 2;
  Tape *t = malloc(sizeof(Tape) * count);
  for (int i = 0; i < count; i++) {
    if (fread(&length, 4, 1, tapes) != 1) return 2;
    t[i] = (Tape){malloc(sizeof(Op) * length), length};
    if (fread(t[i].ops, sizeof(Op), length, tapes) != (size_t)length) return 2;
    if (length + 1 > most) most = length + 1;
  }
  if (argv[1][0] == 'm') {
    struct { int32_t solid; float h, box[6]; } job;
    while (fread(&job, sizeof job, 1, in) == 1) mesh(t + job.solid, job.h, job.box, out);
  } else {
    int32_t head[2];
    while (fread(head, 4, 2, in) == 2) {
      float *p = malloc((size_t)head[1] * 24 + 4);
      if (fread(p, 24, head[1], in) != (size_t)head[1]) return 3;
      float *r = malloc((size_t)head[1] * 12 + 4);
      if (argv[1][0] == 'd') {
        scratch(1);
        drop(t + head[0], head[1], p, p + (size_t)head[1] * 3, r);
        scratch(0);
        fwrite(p, 12, head[1], out);
        fwrite(r, 12, head[1], out);
        free(p); free(r);
        continue;
      }
      Worn worn[THREADS];
      pthread_t thread[THREADS];
      pthread_attr_t attr;
      pthread_attr_init(&attr);
      pthread_attr_setstacksize(&attr, 8 << 20);
      for (int i = 0; i < THREADS; i++) { worn[i] = (Worn){t + head[0], head[1], i, p, p + (size_t)head[1] * 3, r}; pthread_create(thread + i, &attr, wear, worn + i); }
      for (int i = 0; i < THREADS; i++) pthread_join(thread[i], 0);
      fwrite(r, 12, head[1], out);
      free(p); free(r);
    }
  }
  return fclose(out);
}
