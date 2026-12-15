# p5-epi-sridi

`p5-epi-sridi` adds lightweight 3D shape and scene helpers to p5.js sketches,
with an emphasis on clean vector-style drawing and SVG export for plotting.
Create a shape from polygon faces, place it in a scene, draw or animate it, and
export one or more scenes as SVG.

## Use in OpenProcessing

The distribution is an IIFE build that exposes the `EpiSriDiPckg` global. Add
the distribution URL as an external script/library in your OpenProcessing
sketch:

```text
https://cdn.jsdelivr.net/gh/epibyte/p5_epi_sridi@v0.0.5/dist/p5-epi-sridi.js
```

Use a release tag that contains the distribution file. The examples below use
p5.js global mode, as provided by OpenProcessing.

### Minimal sketch

This sketch creates and draws a tetrahedron. Press **S** to download an SVG.

```js
let scene;

function setup() {
  createCanvas(480, 480);

  const r = 90;
  const vertices = [
    createVector(0, -r, 0),
    createVector(-r, r, r),
    createVector(r, r, r),
    createVector(0, r, -r)
  ];
  const faces = [
    [vertices[0], vertices[2], vertices[1]],
    [vertices[0], vertices[3], vertices[2]],
    [vertices[0], vertices[1], vertices[3]],
    [vertices[1], vertices[2], vertices[3]]
  ];

  const shape = new EpiSriDiPckg.Shape3D(faces, color(80, 130, 200));
  shape.explode(p5.Vector.random3D().mult(r), 1.5);
  scene = new EpiSriDiPckg.Scene3D([shape], width, height, width / 2, height / 2);
}

function draw() {
  background(250);
  scene.update();
  scene.draw();
}

function keyPressed() {
  if (key === 's' || key === 'S') {
    const svgCode = EpiSriDiPckg.SVG.scenesToSVG(scene, width, height);
    EpiSriDiPckg.SVG.downloadSVGFile(svgCode);
  }
}
```

Pass one scene or an array of scenes to `SVG.scenesToSVG`:

```js
const svgCode = EpiSriDiPckg.SVG.scenesToSVG([sceneA, sceneB], width, height);
EpiSriDiPckg.SVG.downloadSVGFile(svgCode, 'plot.svg');
```

## Classes

### `Scene3D`

Owns a collection of shapes, a viewport, and camera settings.

- `new Scene3D(shapes, width, height, centerX, centerY)` — create a scene.
- `setCam(camera)` — replace camera settings (`pos`, `fov`, and `zoom`).
- `update()` and `draw()` — update and render its shapes.
- `explode(origin)` — apply an outward impulse to the shapes.
- `cutShapesWithPlane(size)` — split shapes with a randomly placed plane.
- `gravShapes()` — apply gravity based on the shapes' vertical positions.
- `toSVG(sceneIndex)` — return this scene's SVG group fragment.

`cutShapesWithPlane()` currently uses the sketch-level p5 helpers
`getRandomColor()` and `getDevColor()` to color the resulting pieces. Define
those functions in the sketch before calling it.

### `Shape3D`

Represents a 3D object as an array of polygon faces. Each face is an array of
p5 vectors, listed cyclically around the face boundary.

For reliable front/back classification and plane cutting, provide a closed
mesh with consistent face winding: adjacent faces must traverse their shared
edge in opposite directions. `Shape3D` copies the input vertices and uses the
mesh's signed volume to correct the global winding by reversing all faces when
needed. It does not repair individual faces with inconsistent winding, nor
does it infer outward orientation for open or non-manifold meshes.

- `new Shape3D(faces, color)` — create a shape from polygon faces.
- `update()` and `drawPrj(offset, camera, viewportSize)` — update and project
  the shape for the given viewport size.
- `setGravity(vector)` — set its gravity acceleration.
- `explode(origin, force)` — apply an impulse and rotation.
- `toSVG(shapeIndex)` — serialize its most recently drawn plotter paths.

### `Plane3D`

Represents a plane using a point and a normal vector. It is also used internally
by `Scene3D.cutShapesWithPlane()`.

- `new Plane3D(point, normal)`
- `distanceTo(point)`
- `lineIntersection(start, end)`
- `clipPolygon(polygon)`
- `uniquePoints(points, tolerance)`
- `sortPoints(points)`

### `SVG`

Static utilities for collecting and downloading SVG output.

- `SVG.scenesToSVG(sceneOrScenes, width, height)` — return a complete SVG
  document from one scene or an array of scenes.
- `SVG.downloadSVGFile(svgCode, fileName)` — download SVG text in the browser.

The library uses p5.js global-mode functions and vectors; load p5.js before the
distribution. For source/build instructions, see [rollup.config.mjs](./rollup.config.mjs).
