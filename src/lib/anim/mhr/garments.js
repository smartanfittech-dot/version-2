/**
 * Garments - the tee and shorts, fitted and wrapped onto the body.
 *
 * Copied verbatim from the mobile app (Smartan-Rehabilitation-main/assets/web/
 * garments.js) so it stays diffable against its source; the only changes are
 * this header, `window.Garments =` becoming a module export, and the note on
 * `build` below. Types in garments.d.ts.
 *
 * `build` and `refresh` reach for a global THREE, as they did in the mobile
 * viewer's page. Nothing here calls them: the replay builds its meshes in
 * React Three Fiber and uses only fit / wrapBind / wrapApply / meshNormals /
 * vertexTriangles, which are plain arithmetic and run in a worker as well.
 */
/* global THREE */

// Clothes for the SMPL-X body: fit them to a patient, bind them to its bones.
//
// WHAT THIS IS
// ------------
// A tee and a pair of shorts, sculpted once in Blender over the SMPL-X
// template and bound to it by a displacement field. There is no cloth
// simulation here and there is none in Blender either: the creases are
// sculpted geometry, and dressing a new patient moves each garment vertex by a
// smoothed average of how the body moved under it. See
// ~/Downloads/blender_recovery/CLOTHING_PIPELINE.md for how the meshes were
// built; this file is only the runtime half.
//
// THE BINDING WAS AGAINST THE WRONG VERTEX ORDER
// ----------------------------------------------
// Worth knowing, because the bug was invisible and the fix lives in the asset
// rather than here. `bind_idx` as Blender exported it indexed the first 10,475
// vertices of the 11,313-vertex GLB — a truncation, not the SMPL-X order the
// clips use. Those two orders agree for a while and then diverge wherever the
// GLB splits a vertex along a UV seam, which is 838 times, concentrated in the
// hands and face. Fed the app's `v_shaped` it would not have crashed; every
// garment vertex would simply have followed the wrong body vertex, and the
// drape would have been quietly wrong in a way no error could report.
//
// tools/pack_garments.py remaps the indices through an exact position
// correspondence before packing, so what arrives here is already in SMPL-X
// order. The check that it is: refitting the three bodies Blender fitted
// reproduces its own results to 0.000mm median.
//
// THE PUSH-OUT PASS
// -----------------
// The fit alone is not enough and the failure is ugly: the body comes through
// the shirt. It happens because the displacement field is a smoothed average.
// Where the body gains girth at a sharp curve — the shoulder blades are the
// worst — the 24-neighbour Gaussian moves the garment by less than the skin
// underneath it actually moved, and the skin arrives on the outside. It reads
// as a ragged hole torn in the back of the tee.
//
// Blender fixes this with closest-point queries against the body mesh, which
// means a BVH. There is a cheaper answer here that needs no new structure at
// all: every garment vertex already names the 24 body vertices nearest to it,
// so the nearest surface is already in hand. Take the closest of those, read
// the body's normal there, and if the garment is behind that plane push it
// back in front by the clearance.
//
// A per-vertex snap on its own leaves spikes its neighbours cannot follow, so
// the correction is relaxed across the garment's own edges before it is
// applied. That is the same reasoning as Blender's relax step, which took the
// worst edge stretch on the real patient's shorts from 6.105x to 1.742x.
const Garments = (function () {
  var K = 24;   // body vertices bound to each garment vertex

  /// Move the garment onto a body, by the field the binding describes.
  ///
  /// `D = v_shaped - v_template` is how far each body vertex moved away from
  /// the template. A garment vertex moves by the weighted average of `D` over
  /// the 24 body vertices it is bound to. The sculpted creases live in the
  /// rest position and are only ever translated, so they cannot be smoothed
  /// away by this no matter how strange the body is.
  function fit(g, tag, vShaped) {
    var rest = g[tag + '_verts'];
    var idx = g[tag + '_bind_idx'];
    var w = g[tag + '_bind_w'];
    var tmpl = g.v_template;
    var n = rest.length / 3;
    var out = new Float32Array(rest.length);
    for (var i = 0; i < n; i++) {
      var dx = 0, dy = 0, dz = 0;
      var base = i * K;
      for (var k = 0; k < K; k++) {
        var b = idx[base + k] * 3;
        var ww = w[base + k];
        dx += ww * (vShaped[b] - tmpl[b]);
        dy += ww * (vShaped[b + 1] - tmpl[b + 1]);
        dz += ww * (vShaped[b + 2] - tmpl[b + 2]);
      }
      out[i * 3] = rest[i * 3] + dx;
      out[i * 3 + 1] = rest[i * 3 + 1] + dy;
      out[i * 3 + 2] = rest[i * 3 + 2] + dz;
    }
    return out;
  }

  /// A garment as a plain Mesh. Deliberately NOT a SkinnedMesh.
  ///
  /// It was one, sharing the body's skeleton, and that is what tore it apart:
  /// see [wrapBind]. Now the wrap writes absolute posed positions into the
  /// position attribute every frame, so any GPU skinning on top would deform
  /// an already-deformed mesh a second time — the garment would fly off the
  /// body at the first bone rotation.
  ///
  /// It carries no skinIndex, no skinWeight, and its material must not set
  /// `skinning`. There is nothing left for a bone to do to it.
  function build(g, tag, fitted, material) {
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(fitted, 3));
    // Only if the garment actually has them. The SMPL-X tee ships UVs for its
    // height map; the MHR one is cut from the body at runtime and has none, and
    // setting the attribute from an array that does not exist hands three.js an
    // undefined buffer. It does not complain at that point — it throws reading
    // BYTES_PER_ELEMENT once a frame, from inside the renderer, with nothing on
    // screen and no clue which mesh is at fault.
    if (g[tag + '_uv']) {
      geo.setAttribute('uv', new THREE.BufferAttribute(g[tag + '_uv'], 2));
    }
    geo.setIndex(new THREE.BufferAttribute(g[tag + '_faces'], 1));
    geo.computeVertexNormals();

    var mesh = new THREE.Mesh(geo, material);
    mesh.frustumCulled = false;
    return mesh;
  }

  /// Recompute normals after the geometry has been refitted in place.
  function refresh(mesh, fitted) {
    mesh.geometry.attributes.position.array.set(fitted);
    mesh.geometry.attributes.position.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
    mesh.geometry.attributes.normal.needsUpdate = true;
  }

  /// Make a body heavier or lighter, without inverting it.
  ///
  /// The shared asset ships `posedirs` but no `shapedirs`, so a genuine SMPL-X
  /// beta cannot be evaluated from anything in the repo and a body of a chosen
  /// build cannot be generated. This is the stand-in: scale every vertex away
  /// from the body's own vertical centreline, by height band.
  ///
  /// Radially about a per-height axis, NOT along vertex normals. Displacing
  /// along normals is the obvious way to fake girth and it turns the geometry
  /// inside out wherever the surface is pinched — the crotch especially, which
  /// reached 19x edge stretch on the body itself. Scaling about an axis cannot
  /// invert, because no vertex crosses the axis.
  ///
  /// It is not a real body shape and nothing measured here transfers to one.
  /// It exists to answer "does the garment track a body it was not sculpted
  /// for", which it can answer honestly.
  function girth(vShaped, amount) {
    if (Math.abs(amount - 1) < 1e-6) return vShaped;
    var n = vShaped.length / 3;
    var BANDS = 48;
    var lo = Infinity, hi = -Infinity;
    for (var i = 0; i < n; i++) {
      var y = vShaped[i * 3 + 1];
      if (y < lo) lo = y;
      if (y > hi) hi = y;
    }
    var span = (hi - lo) || 1;
    var sx = new Float64Array(BANDS), sz = new Float64Array(BANDS);
    var cnt = new Float64Array(BANDS);
    for (i = 0; i < n; i++) {
      var b = Math.min(BANDS - 1,
        Math.floor((vShaped[i * 3 + 1] - lo) / span * BANDS));
      sx[b] += vShaped[i * 3];
      sz[b] += vShaped[i * 3 + 2];
      cnt[b]++;
    }
    for (b = 0; b < BANDS; b++) {
      if (cnt[b] > 0) { sx[b] /= cnt[b]; sz[b] /= cnt[b]; }
      else if (b > 0) { sx[b] = sx[b - 1]; sz[b] = sz[b - 1]; }
    }
    // Smoothed along the height, or the band edges show as horizontal steps
    // right across the torso.
    var ax = new Float64Array(BANDS), az = new Float64Array(BANDS);
    for (b = 0; b < BANDS; b++) {
      var a = Math.max(0, b - 2), c = Math.min(BANDS - 1, b + 2), m = 0;
      for (var q = a; q <= c; q++) { ax[b] += sx[q]; az[b] += sz[q]; m++; }
      ax[b] /= m; az[b] /= m;
    }
    var out = new Float32Array(vShaped.length);
    for (i = 0; i < n; i++) {
      var y2 = vShaped[i * 3 + 1];
      var t = (y2 - lo) / span * BANDS - 0.5;
      var b0 = Math.max(0, Math.min(BANDS - 1, Math.floor(t)));
      var b1 = Math.max(0, Math.min(BANDS - 1, b0 + 1));
      var f = Math.max(0, Math.min(1, t - b0));
      var cx = ax[b0] * (1 - f) + ax[b1] * f;
      var cz = az[b0] * (1 - f) + az[b1] * f;
      out[i * 3] = cx + (vShaped[i * 3] - cx) * amount;
      out[i * 3 + 1] = y2;
      out[i * 3 + 2] = cz + (vShaped[i * 3 + 2] - cz) * amount;
    }
    return out;
  }

  /// Per-vertex normals for the body, area weighted by the faces meeting it.
  ///
  /// Recomputed whenever the body changes shape, because the whole point of
  /// the push-out is to know which way "outward" points on THIS body.
  function bodyNormals(vShaped, faces) {
    var n = vShaped.length / 3;
    var out = new Float32Array(n * 3);
    for (var f = 0; f < faces.length; f += 3) {
      var a = faces[f] * 3, b = faces[f + 1] * 3, c = faces[f + 2] * 3;
      var ux = vShaped[b] - vShaped[a];
      var uy = vShaped[b + 1] - vShaped[a + 1];
      var uz = vShaped[b + 2] - vShaped[a + 2];
      var vx = vShaped[c] - vShaped[a];
      var vy = vShaped[c + 1] - vShaped[a + 1];
      var vz = vShaped[c + 2] - vShaped[a + 2];
      // Unnormalised, so a big triangle counts for more than a sliver.
      var nx = uy * vz - uz * vy;
      var ny = uz * vx - ux * vz;
      var nz = ux * vy - uy * vx;
      out[a] += nx; out[a + 1] += ny; out[a + 2] += nz;
      out[b] += nx; out[b + 1] += ny; out[b + 2] += nz;
      out[c] += nx; out[c + 1] += ny; out[c + 2] += nz;
    }
    for (var i = 0; i < n; i++) {
      var x = out[i * 3], y = out[i * 3 + 1], z = out[i * 3 + 2];
      var len = Math.sqrt(x * x + y * y + z * z) || 1;
      out[i * 3] = x / len; out[i * 3 + 1] = y / len; out[i * 3 + 2] = z / len;
    }
    return out;
  }

  /// Neighbour lists for a triangle mesh, as a flat CSR pair.
  function adjacencyOf(faces, n) {
    var counts = new Int32Array(n);
    var i;
    for (i = 0; i < faces.length; i += 3) {
      counts[faces[i]] += 2; counts[faces[i + 1]] += 2; counts[faces[i + 2]] += 2;
    }
    var start = new Int32Array(n + 1);
    for (i = 0; i < n; i++) start[i + 1] = start[i] + counts[i];
    var fill = start.slice(0, n);
    var nbr = new Int32Array(start[n]);
    for (i = 0; i < faces.length; i += 3) {
      var a = faces[i], b = faces[i + 1], c = faces[i + 2];
      nbr[fill[a]++] = b; nbr[fill[a]++] = c;
      nbr[fill[b]++] = a; nbr[fill[b]++] = c;
      nbr[fill[c]++] = a; nbr[fill[c]++] = b;
    }
    return { start: start, nbr: nbr };
  }

  /// Cached per garment: the topology never changes, only the positions.
  function adjacency(g, tag) {
    var key = tag + '_adj';
    if (!g[key]) {
      g[key] = adjacencyOf(g[tag + '_faces'], g[tag + '_verts'].length / 3);
    }
    return g[key];
  }

  /// Body vertex -> the triangles that touch it, as a flat CSR pair.
  function vertexTriangles(faces, n) {
    var counts = new Int32Array(n), i;
    for (i = 0; i < faces.length; i++) counts[faces[i]]++;
    var start = new Int32Array(n + 1);
    for (i = 0; i < n; i++) start[i + 1] = start[i] + counts[i];
    var fill = start.slice(0, n);
    var tri = new Int32Array(start[n]);
    for (i = 0; i < faces.length; i += 3) {
      var t = i / 3;
      tri[fill[faces[i]]++] = t;
      tri[fill[faces[i + 1]]++] = t;
      tri[fill[faces[i + 2]]++] = t;
    }
    return { start: start, tri: tri };
  }

  /// Closest point on a triangle to p, as barycentric weights.
  ///
  /// The standard region test — Ericson, Real-Time Collision Detection. Returns
  /// weights that sum to one and are clamped into the triangle, so a garment
  /// vertex hanging off the end of a sleeve still lands on real geometry
  /// instead of on the triangle's infinite plane.
  function closestBary(px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz, out) {
    var abx = bx - ax, aby = by - ay, abz = bz - az;
    var acx = cx - ax, acy = cy - ay, acz = cz - az;
    var apx = px - ax, apy = py - ay, apz = pz - az;
    var d1 = abx * apx + aby * apy + abz * apz;
    var d2 = acx * apx + acy * apy + acz * apz;
    if (d1 <= 0 && d2 <= 0) { out[0] = 1; out[1] = 0; out[2] = 0; return; }
    var bpx = px - bx, bpy = py - by, bpz = pz - bz;
    var d3 = abx * bpx + aby * bpy + abz * bpz;
    var d4 = acx * bpx + acy * bpy + acz * bpz;
    if (d3 >= 0 && d4 <= d3) { out[0] = 0; out[1] = 1; out[2] = 0; return; }
    var vc = d1 * d4 - d3 * d2;
    if (vc <= 0 && d1 >= 0 && d3 <= 0) {
      var v0 = d1 / (d1 - d3);
      out[0] = 1 - v0; out[1] = v0; out[2] = 0; return;
    }
    var cpx = px - cx, cpy = py - cy, cpz = pz - cz;
    var d5 = abx * cpx + aby * cpy + abz * cpz;
    var d6 = acx * cpx + acy * cpy + acz * cpz;
    if (d6 >= 0 && d5 <= d6) { out[0] = 0; out[1] = 0; out[2] = 1; return; }
    var vb = d5 * d2 - d1 * d6;
    if (vb <= 0 && d2 >= 0 && d6 <= 0) {
      var w0 = d2 / (d2 - d6);
      out[0] = 1 - w0; out[1] = 0; out[2] = w0; return;
    }
    var va = d3 * d6 - d5 * d4;
    if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) {
      var w1 = (d4 - d3) / ((d4 - d3) + (d5 - d6));
      out[0] = 0; out[1] = 1 - w1; out[2] = w1; return;
    }
    var denom = 1 / (va + vb + vc);
    var vv = vb * denom, ww = vc * denom;
    out[0] = 1 - vv - ww; out[1] = vv; out[2] = ww;
  }

  /// Attach the garment to the body's SURFACE, not to its bones.
  ///
  /// WHY THE GARMENT IS NOT SKINNED ANY MORE
  /// ---------------------------------------
  /// It was, and that is what tore the shorts apart at a raised hip. The fit
  /// wraps the garment onto the body and is exact; then linear blend skinning
  /// deformed the garment *independently*, by its own weights, and at ninety
  /// degrees the two answers differed by centimetres. Nothing was wrong at
  /// rest, which is why no amount of rest-pose push-out ever helped.
  ///
  /// There was a second fault underneath it. The 24-nearest binding measures
  /// Euclidean distance, so on the inner thigh it reaches across the crotch
  /// gap and picks up the opposite leg. Weights derived through it gave shorts
  /// vertices near-even blends of both hips, which is the worst case linear
  /// blend skinning has.
  ///
  /// So the garment is bound to a triangle instead: which triangle, where in
  /// it, and how far off it in that triangle's own frame. Posing the body
  /// moves the triangle and the garment vertex rides with it. The garment
  /// becomes a function of the body surface, so it cannot disagree with the
  /// body, cannot collapse on its own, and needs no skin weights at all —
  /// which deletes the crotch-gap problem rather than mitigating it.
  ///
  /// This is what Blender's Surface Deform modifier does, and what a Maya wrap
  /// deformer does. It is also cheaper than the skinning it replaces.
  ///
  /// THE CANDIDATE TRIANGLES ARE ALREADY KNOWN
  /// -----------------------------------------
  /// Finding the nearest triangle out of 20,908 would need a spatial index.
  /// It does not have to: the binding already names the nearest body vertex,
  /// measured and confirmed to be the true nearest of all 10,475. Only the
  /// six or so triangles touching that vertex can hold the closest point, so
  /// the search is six exact tests instead of a tree.
  ///
  /// Normals are interpolated from the vertices, never taken from the face.
  /// A face normal is constant across the triangle and flips hard at the
  /// crease, which is exactly where the hip is.
  /// Per-vertex normals for any indexed mesh.
  function meshNormals(verts, faces) {
    var out = new Float32Array(verts.length);
    for (var f = 0; f < faces.length; f += 3) {
      var a = faces[f] * 3, b = faces[f + 1] * 3, c = faces[f + 2] * 3;
      var ux = verts[b] - verts[a], uy = verts[b + 1] - verts[a + 1],
          uz = verts[b + 2] - verts[a + 2];
      var vx = verts[c] - verts[a], vy = verts[c + 1] - verts[a + 1],
          vz = verts[c + 2] - verts[a + 2];
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      out[a] += nx; out[a + 1] += ny; out[a + 2] += nz;
      out[b] += nx; out[b + 1] += ny; out[b + 2] += nz;
      out[c] += nx; out[c + 1] += ny; out[c + 2] += nz;
    }
    for (var i = 0; i < out.length; i += 3) {
      var l = Math.sqrt(out[i] * out[i] + out[i + 1] * out[i + 1] +
                        out[i + 2] * out[i + 2]) || 1;
      out[i] /= l; out[i + 1] /= l; out[i + 2] /= l;
    }
    return out;
  }

  function wrapBind(g, tag, fitted, body, normals, vertTris, faces) {
    var idx = g[tag + '_bind_idx'], w = g[tag + '_bind_w'];
    var n = fitted.length / 3;
    var tri = new Int32Array(n);
    var bary = new Float32Array(n * 3);
    var off = new Float32Array(n * 3);
    var support = new Float32Array(n);
    var bc = [0, 0, 0];
    var gn = meshNormals(fitted, g[tag + '_faces']);

    for (var i = 0; i < n; i++) {
      var px = fitted[i * 3], py = fitted[i * 3 + 1], pz = fitted[i * 3 + 2];
      var gx = gn[i * 3], gy = gn[i * 3 + 1], gz = gn[i * 3 + 2];
      // The nearest bound body vertex WHOSE NORMAL AGREES with the fabric's.
      //
      // Plain nearest is wrong on the inner thigh. The binding measures
      // Euclidean distance, so across the crotch gap the closest body vertex
      // is often on the opposite leg — whose normal points back at this one.
      // Bound there, the vertex is torn in half the moment the legs separate.
      // Requiring the normals to agree rejects the far leg outright. On the
      // shorts this moves 157 of 2,914 bindings and takes edges past 1.5x
      // from 6.1% to 3.9%.
      var nearest = -1, nd = Infinity, at = i * K;
      var loose = -1, ld = Infinity, best = 0;
      for (var k = 0; k < K; k++) {
        if (w[at + k] <= 0) continue;
        var bv = idx[at + k], b3 = bv * 3;
        var dx = px - body[b3], dy = py - body[b3 + 1], dz = pz - body[b3 + 2];
        var d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < ld) { ld = d2; loose = bv; }
        var dot = gx * normals[b3] + gy * normals[b3 + 1] + gz * normals[b3 + 2];
        if (dot > best) best = dot;
        if (dot > 0.3 && d2 < nd) { nd = d2; nearest = bv; }
      }
      support[i] = best;
      // Nothing agreed: this vertex has no body under it at all. That is real
      // on the shorts, where the crotch bridge spans the air between the legs.
      if (nearest < 0) nearest = loose;
      if (nearest < 0) { tri[i] = 0; bary[i * 3] = 1; continue; }

      var bestT = -1, bestD = Infinity, bb = [1, 0, 0];
      for (var e = vertTris.start[nearest]; e < vertTris.start[nearest + 1]; e++) {
        var t = vertTris.tri[e], f = t * 3;
        var a = faces[f] * 3, b = faces[f + 1] * 3, c = faces[f + 2] * 3;
        closestBary(px, py, pz,
          body[a], body[a + 1], body[a + 2],
          body[b], body[b + 1], body[b + 2],
          body[c], body[c + 1], body[c + 2], bc);
        var qx = bc[0] * body[a] + bc[1] * body[b] + bc[2] * body[c];
        var qy = bc[0] * body[a + 1] + bc[1] * body[b + 1] + bc[2] * body[c + 1];
        var qz = bc[0] * body[a + 2] + bc[1] * body[b + 2] + bc[2] * body[c + 2];
        var ex = px - qx, ey = py - qy, ez = pz - qz;
        var dist = ex * ex + ey * ey + ez * ez;
        if (dist < bestD) {
          bestD = dist; bestT = t;
          bb[0] = bc[0]; bb[1] = bc[1]; bb[2] = bc[2];
        }
      }
      tri[i] = bestT;
      bary[i * 3] = bb[0]; bary[i * 3 + 1] = bb[1]; bary[i * 3 + 2] = bb[2];

      var frame = frameAt(bestT, bb, body, normals, faces);
      var ox = px - frame.px, oy = py - frame.py, oz = pz - frame.pz;
      off[i * 3] = ox * frame.tx + oy * frame.ty + oz * frame.tz;
      off[i * 3 + 1] = ox * frame.nx + oy * frame.ny + oz * frame.nz;
      off[i * 3 + 2] = ox * frame.bx + oy * frame.by + oz * frame.bz;
    }
    return { tri: tri, bary: bary, off: off, support: support, count: n };
  }

  var _frame = {
    px: 0, py: 0, pz: 0, tx: 0, ty: 0, tz: 0,
    nx: 0, ny: 0, nz: 0, bx: 0, by: 0, bz: 0,
  };

  /// The tangent frame at a barycentric point of a triangle. Reused object:
  /// this is called twice per garment vertex per frame and allocating here
  /// would hand the collector 22,000 objects a frame.
  function frameAt(t, bc, verts, normals, faces) {
    var f = t * 3;
    var a = faces[f] * 3, b = faces[f + 1] * 3, c = faces[f + 2] * 3;
    var w0 = bc[0], w1 = bc[1], w2 = bc[2];
    _frame.px = w0 * verts[a] + w1 * verts[b] + w2 * verts[c];
    _frame.py = w0 * verts[a + 1] + w1 * verts[b + 1] + w2 * verts[c + 1];
    _frame.pz = w0 * verts[a + 2] + w1 * verts[b + 2] + w2 * verts[c + 2];

    var nx = w0 * normals[a] + w1 * normals[b] + w2 * normals[c];
    var ny = w0 * normals[a + 1] + w1 * normals[b + 1] + w2 * normals[c + 1];
    var nz = w0 * normals[a + 2] + w1 * normals[b + 2] + w2 * normals[c + 2];
    var nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;

    // Tangent from an edge, then Gram-Schmidt against the normal, so the
    // frame is orthonormal however the triangle is shaped.
    var tx = verts[b] - verts[a];
    var ty = verts[b + 1] - verts[a + 1];
    var tz = verts[b + 2] - verts[a + 2];
    var dot = tx * nx + ty * ny + tz * nz;
    tx -= dot * nx; ty -= dot * ny; tz -= dot * nz;
    var tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
    if (tl < 1e-12) { tx = 1; ty = 0; tz = 0; tl = 1; }
    tx /= tl; ty /= tl; tz /= tl;

    _frame.tx = tx; _frame.ty = ty; _frame.tz = tz;
    _frame.nx = nx; _frame.ny = ny; _frame.nz = nz;
    _frame.bx = ny * tz - nz * ty;
    _frame.by = nz * tx - nx * tz;
    _frame.bz = nx * ty - ny * tx;
    return _frame;
  }

  /// Rebuild the garment from a posed body. This is the per-frame cost.
  ///
  /// `lift` is a constant push along the surface normal, in metres. The
  /// garments are zero-thickness shells, so a couple of millimetres of it
  /// stands in for the fabric that is not modelled and absorbs the small
  /// disagreements that remain.
  function wrapApply(binding, verts, normals, faces, lift, out) {
    var n = binding.count;
    var tri = binding.tri, bary = binding.bary, off = binding.off;
    var bc = [0, 0, 0];
    for (var i = 0; i < n; i++) {
      bc[0] = bary[i * 3]; bc[1] = bary[i * 3 + 1]; bc[2] = bary[i * 3 + 2];
      var fr = frameAt(tri[i], bc, verts, normals, faces);
      var ox = off[i * 3], oy = off[i * 3 + 1] + lift, oz = off[i * 3 + 2];
      out[i * 3] = fr.px + fr.tx * ox + fr.nx * oy + fr.bx * oz;
      out[i * 3 + 1] = fr.py + fr.ty * ox + fr.ny * oy + fr.by * oz;
      out[i * 3 + 2] = fr.pz + fr.tz * ox + fr.nz * oy + fr.bz * oz;
    }
    return out;
  }

  /// Which body triangles are hidden under the clothes.
  ///
  /// THE ONLY WAY POKE-THROUGH STOPS BEING POSSIBLE
  /// ----------------------------------------------
  /// Every other defence is a race the fabric can lose. The fit smooths, so it
  /// under-shoots at sharp curves. The push-out corrects the rest pose and
  /// says nothing about frame 94 of a leg raise, where the hip has rotated and
  /// the skin arrives somewhere the rest pose never described. Per-frame
  /// correction would cost more than the frame budget: the refit alone is over
  /// 100ms.
  ///
  /// So the skin under the clothes is not drawn at all. This is what every
  /// clothed-avatar system does — Second Life calls it an alpha mask, CLO and
  /// Reallusion call it an opacity map — and it is exact rather than
  /// approximate: geometry that is never submitted cannot appear through
  /// anything, in any pose, at any body shape, for no per-frame cost.
  ///
  /// HOW THE MASK IS DERIVED
  /// -----------------------
  /// From the binding, which already says which body vertices each garment
  /// vertex sits over. Summing the bind weights arriving at each body vertex
  /// gives how much fabric is attached to it, and that is high under the
  /// garment and falls to nothing outside it.
  ///
  /// Then eroded, which is the part that matters. Un-eroded, the mask reaches
  /// about 50mm past each hem — the binding is a wide Gaussian and does not
  /// stop at the fabric's edge — so hiding it cuts a hole in the neck above
  /// the collar and a band of missing thigh below the shorts. Three rings of
  /// erosion pulls both masks inside their own hems: the tee's from
  /// y -0.513..0.180 to -0.446..0.156 against a garment spanning
  /// -0.461..0.163, and the shorts' likewise. The skin just inside the hem
  /// stays drawn, and the fabric covers it.
  ///
  /// A triangle is dropped only when all three of its corners are masked, so
  /// the surviving mesh keeps a clean edge along the boundary.
  function hiddenBody(g, asset, tags, threshold, rings) {
    var key = '_hidden_' + tags.join('_');
    if (g[key]) return g[key];

    var faces = asset.faces;
    var n = g.v_template.length / 3;
    var cover = new Float32Array(n);
    for (var t = 0; t < tags.length; t++) {
      var tag = tags[t];
      if (!g[tag + '_bind_idx']) continue;
      var idx = g[tag + '_bind_idx'], w = g[tag + '_bind_w'];
      for (var i = 0; i < idx.length; i++) cover[idx[i]] += w[i];
    }

    var mask = new Uint8Array(n);
    for (i = 0; i < n; i++) mask[i] = cover[i] >= threshold ? 1 : 0;

    var adj = adjacencyOf(faces, n);
    for (var r = 0; r < rings; r++) {
      var next = mask.slice();
      for (i = 0; i < n; i++) {
        if (!mask[i]) continue;
        for (var e = adj.start[i]; e < adj.start[i + 1]; e++) {
          if (!mask[adj.nbr[e]]) { next[i] = 0; break; }
        }
      }
      mask = next;
    }

    var kept = [];
    for (var f = 0; f < faces.length; f += 3) {
      var a = faces[f], b = faces[f + 1], c = faces[f + 2];
      if (mask[a] && mask[b] && mask[c]) continue;
      kept.push(a, b, c);
    }
    var Ctor = n > 65535 ? Uint32Array : Uint16Array;
    g[key] = {
      index: new Ctor(kept),
      dropped: (faces.length - kept.length) / 3,
      total: faces.length / 3,
    };
    return g[key];
  }

  /// Signed distance from each garment vertex to the body, along the body's
  /// normal at the nearest of the vertices it is bound to.
  ///
  /// Nearest of the BOUND vertices, not of all 10,475. Measured on the
  /// template those two pick the same body vertex every single time, for both
  /// garments — the binding chose its 24 by proximity, so the closest one is
  /// already there. That is what makes a push-out possible without a BVH.
  function standoff(g, tag, pts, vShaped, normals, out) {
    var idx = g[tag + '_bind_idx'];
    var w = g[tag + '_bind_w'];
    var n = pts.length / 3;
    out = out || new Float32Array(n);
    for (var i = 0; i < n; i++) {
      var gx = pts[i * 3], gy = pts[i * 3 + 1], gz = pts[i * 3 + 2];
      var best = -1, bestD = Infinity, base = i * K;
      for (var k = 0; k < K; k++) {
        if (w[base + k] <= 0) continue;
        var b = idx[base + k] * 3;
        var dx = gx - vShaped[b], dy = gy - vShaped[b + 1], dz = gz - vShaped[b + 2];
        var d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < bestD) { bestD = d2; best = b; }
      }
      if (best < 0) { out[i] = Infinity; continue; }
      out[i] = (gx - vShaped[best]) * normals[best] +
               (gy - vShaped[best + 1]) * normals[best + 1] +
               (gz - vShaped[best + 2]) * normals[best + 2];
    }
    return out;
  }

  /// How the garment sat on the body it was sculpted over. Computed once.
  ///
  /// THIS IS THE THING THE PUSH-OUT MEASURES AGAINST
  /// -----------------------------------------------
  /// The first version compared against a flat 1.5mm and pushed anything
  /// closer. On the template — where the garment is correct by definition,
  /// because it was modelled there — that flagged 893 of 8,364 tee vertices
  /// and shoved them all outward. It did not read as a fix; it read as two
  /// dark slits torn across the waist, which is what happens when you deform
  /// geometry that was already right.
  ///
  /// The reason those 893 are not penetrating: a vertex normal is a plane, and
  /// a plane is a bad stand-in for a curved surface. In the armpit and under
  /// the arm the sculpted fabric genuinely sits behind the nearest vertex's
  /// plane, by up to 2.6mm, while being nowhere near the skin. Blender sees
  /// this correctly because it asks the distance to the nearest triangle.
  ///
  /// So the reference is not a constant, it is the sculpt. Whatever standoff a
  /// vertex had when it was modelled is the standoff it is entitled to keep,
  /// and only losing ground against that counts as the body coming through.
  /// By construction this reports zero on the template, which is the one
  /// answer that can be checked.
  function baseline(g, tag, vTemplate, templateNormals) {
    var key = tag + '_baseline';
    if (!g[key]) {
      g[key] = standoff(g, tag, g[tag + '_verts'], vTemplate, templateNormals);
    }
    return g[key];
  }

  /// Push the garment back outside the body, and smooth what that did.
  ///
  /// `clearance` caps how far out a vertex is ever asked to go: Blender uses
  /// 1.5mm for the tee and 3mm for the shorts and the same numbers are used
  /// here. The target is the smaller of that and the vertex's own sculpted
  /// standoff, so fabric that was always close stays close and fabric that
  /// hung free is only corrected once it is genuinely being pierced.
  ///
  /// Returns how many vertices were behind where they belong, which is the
  /// number worth watching: zero on the template, small on a real patient, and
  /// rising with girth is expected rather than alarming.
  function pushOut(g, tag, fitted, vShaped, normals, clearance, rounds,
                   sculpted) {
    var idx = g[tag + '_bind_idx'];
    var w = g[tag + '_bind_w'];
    var n = fitted.length / 3;
    var adj = adjacency(g, tag);
    var corr = new Float32Array(fitted.length);
    var hit = new Uint8Array(n);
    var worst = 0, count = 0;

    for (var pass = 0; pass < rounds; pass++) {
      corr.fill(0);
      hit.fill(0);
      count = 0;
      for (var i = 0; i < n; i++) {
        var gx = fitted[i * 3], gy = fitted[i * 3 + 1], gz = fitted[i * 3 + 2];
        // The nearest of the body vertices this garment vertex is bound to.
        // The binding already chose them for being close, so this is the
        // closest surface without a spatial query.
        var best = -1, bestD = Infinity;
        // `at`, not `base`. It was `base`, which is also the name of the
        // sculpted-standoff parameter — and `var` is function scoped, so the
        // loop counter overwrote the array and `base[i]` read a property off
        // an integer. That is `undefined`, `undefined < clearance` is false,
        // and every vertex silently fell back to the flat clearance: the exact
        // behaviour the baseline was added to replace, reporting the exact
        // same 496 as before it existed.
        var at = i * K;
        for (var k = 0; k < K; k++) {
          if (w[at + k] <= 0) continue;
          var b = idx[at + k] * 3;
          var dx = gx - vShaped[b], dy = gy - vShaped[b + 1], dz = gz - vShaped[b + 2];
          var d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < bestD) { bestD = d2; best = b; }
        }
        if (best < 0) continue;
        var ex = gx - vShaped[best];
        var ey = gy - vShaped[best + 1];
        var ez = gz - vShaped[best + 2];
        var along = ex * normals[best] + ey * normals[best + 1] +
                    ez * normals[best + 2];
        // The smaller of the flat clearance and where this vertex started.
        var want = sculpted && sculpted[i] < clearance
          ? sculpted[i] : clearance;
        // A micron of slack, and it is not cosmetic. `sculpted` is stored as
        // float32 while `along` is recomputed in double from the same inputs,
        // so on the template — where the two are the same measurement — half
        // of them round apart and compare as penetrating. That reported 548
        // vertices through on a body where the answer is exactly zero. The
        // push it produced was around 1e-10 metres, so nothing moved; the
        // count was simply a lie, and a lie in the one number being used to
        // decide whether any of this works.
        if (along >= want - 1e-6) continue;
        var push = want - along;
        if (push > worst) worst = push;
        corr[i * 3] = normals[best] * push;
        corr[i * 3 + 1] = normals[best + 1] * push;
        corr[i * 3 + 2] = normals[best + 2] * push;
        hit[i] = 1;
        count++;
      }
      if (count === 0) break;

      // Grow the corrected set by two rings, so the patch that moves has a
      // border that moves with it rather than a cliff at its edge.
      for (var ring = 0; ring < 2; ring++) {
        var grown = hit.slice();
        for (i = 0; i < n; i++) {
          if (!hit[i]) continue;
          for (var e = adj.start[i]; e < adj.start[i + 1]; e++) grown[adj.nbr[e]] = 1;
        }
        hit = grown;
      }

      // Relax the correction over the garment's own edges. Relaxing the
      // correction and not the positions is what keeps the sculpted creases:
      // nothing smooths the mesh, only the amount each vertex is being moved.
      for (var it = 0; it < 6; it++) {
        var next = corr.slice();
        for (i = 0; i < n; i++) {
          if (!hit[i]) continue;
          var sx = 0, sy = 0, sz = 0, m = 0;
          for (var q = adj.start[i]; q < adj.start[i + 1]; q++) {
            var j = adj.nbr[q];
            sx += corr[j * 3]; sy += corr[j * 3 + 1]; sz += corr[j * 3 + 2]; m++;
          }
          if (!m) continue;
          next[i * 3] += 0.35 * (sx / m - corr[i * 3]);
          next[i * 3 + 1] += 0.35 * (sy / m - corr[i * 3 + 1]);
          next[i * 3 + 2] += 0.35 * (sz / m - corr[i * 3 + 2]);
        }
        corr = next;
      }

      for (i = 0; i < fitted.length; i++) fitted[i] += corr[i];
    }
    return { penetrating: count, worst: worst };
  }

  return {
    fit: fit, build: build, refresh: refresh, girth: girth,
    bodyNormals: bodyNormals, pushOut: pushOut, standoff: standoff,
    baseline: baseline,
    hiddenBody: hiddenBody, vertexTriangles: vertexTriangles,
    wrapBind: wrapBind, wrapApply: wrapApply,
    meshNormals: meshNormals, K: K,
  };
})();

export default Garments;
