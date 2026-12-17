var EpiSriDiPckg = (function (exports) {
	'use strict';

	class Plane3D {

		constructor(planePoint = null, planeNorm = null) {
			this.planePoint = planePoint ? planePoint.copy() : createVector(0, 0, 0);
			this.planeNorm = planeNorm ? planeNorm.copy().normalize() : p5.Vector.random3D();
		}

		distanceTo(point) {
			return p5.Vector.dot(p5.Vector.sub(point, this.planePoint), this.planeNorm);
		}

		lineIntersection(start, end) {
			const direction = p5.Vector.sub(end, start);
			const denominator = this.planeNorm.dot(direction);

			if (Math.abs(denominator) <= 0.001) return null;

			const offset = p5.Vector.sub(start, this.planePoint);
			const t = -this.planeNorm.dot(offset) / denominator;
			if (t < 0 || t > 1) return null;

			return p5.Vector.add(start, direction.mult(t));
		}

		clipPolygon(polygon) {
			const sideA = [];
			const sideB = [];

			for (let i = 0; i < polygon.length; i++) {
				const p1 = polygon[i];
				const p2 = polygon[(i + 1) % polygon.length];
				const d1 = this.distanceTo(p1);
				const d2 = this.distanceTo(p2);

				if (d1 >= 0 && d2 >= 0) {
					sideA.push(p2);
				} else if (d1 >= 0 && d2 < 0) {
					sideA.push(this.lineIntersection(p1, p2));
				} else if (d1 < 0 && d2 >= 0) {
					sideA.push(this.lineIntersection(p1, p2), p2);
				}

				if (d1 <= 0 && d2 <= 0) {
					sideB.push(p2);
				} else if (d1 <= 0 && d2 > 0) {
					sideB.push(this.lineIntersection(p1, p2));
				} else if (d1 > 0 && d2 <= 0) {
					sideB.push(this.lineIntersection(p1, p2), p2);
				}
			}

			return {
				sideA: this.uniquePoints(sideA),
				sideB: this.uniquePoints(sideB)
			};
		}

		uniquePoints(points, tolerance = 0.1) {
			const unique = [];
			for (const point of points) {
				if (point && !unique.some(existing => p5.Vector.dist(point, existing) < tolerance)) {
					unique.push(point);
				}
			}
			return unique;
		}

		sortPoints(points) {
			if (points.length < 3) return points;

			const center = createVector(0, 0, 0);
			for (const point of points) center.add(point);
			center.div(points.length);

			const axisX = p5.Vector.sub(points[0], center).normalize();
			const axisY = p5.Vector.cross(this.planeNorm, axisX).normalize();

			points.sort((a, b) => {
				const va = p5.Vector.sub(a, center);
				const vb = p5.Vector.sub(b, center);
				const angleA = Math.atan2(va.dot(axisY), va.dot(axisX));
				const angleB = Math.atan2(vb.dot(axisY), vb.dot(axisX));
				return angleA - angleB;
			});
			return points;
		}

	} // Plane

	class Shape3D {
		// constructor n-edges
		// ngons = [ [v1, v2, v3, v4], [v5, v6, v7, v8], ... ]
		constructor(ngons, clr) {
			// deep copy, to avoid modifying the original points outside this class
			this.ngons = ngons.map(ngon => ngon.map(pt => pt.copy()));
			this.clr = clr;

			// physics & rotation
			this.vel = createVector(0, 0, 0);
			this.acc = createVector(0, 0, 0);
			this.applyGravity = createVector(0, 0, 0);
			this.rotVel = createVector(0, 0, 0);
			this.setDamping(); // { rotation: 0.98, velocity: 0.99 }

			this.genBbox();
			this.orientOutward();
		}

		static async fromOBJFile(filename, color) {
			const data = await loadStrings(filename);
			return Shape3D.fromOBJData(data, color);
		}

		static fromOBJData(data, color) {
			if (typeof data !== 'string' && !Array.isArray(data)) {
				throw new TypeError('OBJ data must be a string or an array of lines.');
			}

			const lines = typeof data === 'string' ? data.split(/\r?\n/) : data;
			const vertices = [];
			const faces = [];

			for (let lineNumber = 0; lineNumber < lines.length; lineNumber++) {
				if (typeof lines[lineNumber] !== 'string') {
					throw new TypeError(`OBJ line ${lineNumber + 1} must be a string.`);
				}

				const parts = lines[lineNumber].split('#', 1)[0].trim().split(/\s+/);
				if (!parts[0]) continue;

				if (parts[0] === 'v') {
					const coordinates = parts.slice(1, 4).map(Number);
					if (coordinates.length !== 3 || coordinates.some(value => !Number.isFinite(value))) {
						throw new SyntaxError(`Invalid vertex on OBJ line ${lineNumber + 1}.`);
					}
					vertices.push(createVector(...coordinates));
				} else if (parts[0] === 'f') {
					if (parts.length < 4) {
						throw new SyntaxError(`Face on OBJ line ${lineNumber + 1} must have at least three vertices.`);
					}

					const face = parts.slice(1).map(vertexReference => {
						const indexText = vertexReference.split('/')[0];
						const objIndex = Number(indexText);
						if (!Number.isInteger(objIndex) || objIndex === 0) {
							throw new SyntaxError(`Invalid vertex index on OBJ line ${lineNumber + 1}.`);
						}

						const vertexIndex = objIndex > 0 ? objIndex - 1 : vertices.length + objIndex;
						if (vertexIndex < 0 || vertexIndex >= vertices.length) {
							throw new RangeError(`Vertex index out of range on OBJ line ${lineNumber + 1}.`);
						}
						return vertices[vertexIndex];
					});
					faces.push(face);
				}
			}

			return new Shape3D(faces, color);
		}

		drawPlotterData() {
			push();
			noFill();
			
			stroke(this.clr);
			strokeWeight(0.5);
			drawingContext.setLineDash([2, 3]);
			this.drawFaces(this.lastPlotterData.back);
			drawingContext.setLineDash([]);
			
			strokeWeight(0.5);
			this.drawFaces(this.lastPlotterData.intersections || []);

			strokeWeight(2);
			this.drawFaces(this.lastPlotterData.front);
			
			pop();
		}
		drawFaces(faces) {
			for (const face of faces) {
				beginShape();
				for (const v of face) vertex(v.x, v.y);
				endShape();
			}
		}
		pointsToSVGPath(points) {
			if (points.length < 2) return '';
			return `M ${points.map(point => `${point.x} ${point.y}`).join(' L ')}`;
		}

		toSVGHexColor() {
			const channels = [red(this.clr), green(this.clr), blue(this.clr)];
			if (channels.some(channel => !Number.isFinite(channel))) {
				throw new TypeError('Shape color must be a valid p5 color to export SVG.');
			}

			const hex = channels.map(channel =>
				Math.max(0, Math.min(255, Math.round(channel))).toString(16).padStart(2, '0')
			);
			return `#${hex.join('')}`;
		}

		toSVG(shapeIndex = 0) {
			let svg = ` <g id="shape-${shapeIndex}" fill="none" stroke="${this.toSVGHexColor()}">\n`;

			if (this.lastPlotterData) {
				const appendPaths = (paths, attributes) => {
					svg += `  <g ${attributes}>\n`;
					for (const path of paths) {
						const d = this.pointsToSVGPath(path);
						svg += `   <path d="${d}" />\n`;
					}
					svg += '  </g>\n';
				};

				appendPaths(this.lastPlotterData.front, 'id="fg-lines" fill="none" stroke-width="1.2"');
				appendPaths(this.lastPlotterData.back, 'id="bg-lines" fill="none" stroke-width="0.5" stroke-dasharray="2,2" opacity="0.4"');
				appendPaths(this.lastPlotterData.intersections || [], 'id="intersection-lines" fill="none" stroke-width="1"');
			}

			svg += ' </g>\n';
			return svg;
		}
		drawPrj(off, camera, viewportSize) {
			push();

			this.lastPlotterData = {
				front: [], back: [], intersections: []
			};

			const fov = camera.fov === undefined ? 45 : camera.fov;
			const zoom = camera.zoom === undefined ? 2 : camera.zoom;

			for (let ngon of this.ngons) {
				// calculate projected 2D points
				const pts2D = this.camPrj(camera, ngon, fov, zoom, viewportSize).map((p) => p5.Vector.add(p, off));

				// Shoelace-Algorithmus (area in 2D space)
				let area2D = 0;
				let minX = Infinity, maxX = -Infinity;
				let minY = Infinity, maxY = -Infinity;
				for (let i = 0; i < pts2D.length; i++) {
					let j = (i + 1) % pts2D.length;
					area2D += (pts2D[i].x * pts2D[j].y) - (pts2D[j].x * pts2D[i].y);
					minX = Math.min(minX, pts2D[i].x);
					maxX = Math.max(maxX, pts2D[i].x);
					minY = Math.min(minY, pts2D[i].y);
					maxY = Math.max(maxY, pts2D[i].y);
				}
				const projectedExtent = Math.max(maxX - minX, maxY - minY);
				const edgeOnTolerance = Math.max(1, projectedExtent);
				let fullPath = [...pts2D, pts2D[0].copy()];

				if (area2D <= edgeOnTolerance) {
					this.lastPlotterData.front.push(fullPath);
				} else {
					this.lastPlotterData.back.push(fullPath);
				}
			}

			this.drawPlotterData();

			pop();
		}
		camPrj(cam, pts, fov = 45, zoom = 1.0, viewportSize) {
	    if (!Number.isFinite(viewportSize) || viewportSize <= 0) {
	        throw new RangeError('viewportSize must be a positive finite number.');
	    }

	    const prj = [];
	    const pos = cam.pos || cam;
	    const target = cam.target || createVector(0, 0, 0);
	    const up = cam.up || createVector(0, 1, 0);
	    const forward = p5.Vector.sub(target, pos);
	    if (forward.magSq() < 1e-12) forward.set(0, 0, 1);
	    forward.normalize();

	    let right = p5.Vector.cross(up, forward);
	    if (right.magSq() < 1e-12) right = createVector(1, 0, 0);
	    right.normalize();
	    const cameraUp = p5.Vector.cross(forward, right).normalize();

	    const d = (viewportSize / 2) / Math.tan(radians(fov) / 2) * zoom;

	    for (let p of pts) {
	        const relative = p5.Vector.sub(p, pos);
	        const depth = relative.dot(forward);
	        if (depth <= 0.1) continue;

	        const x = relative.dot(right) * d / depth;
	        const y = relative.dot(cameraUp) * d / depth;
	        prj.push(createVector(x, y, depth));
	    }
	    return prj;
	}

		setGravity(g) {
			this.applyGravity = g.copy();
		}

		setDamping(rot = 0.98, vel = 0.99) {
			if (!Number.isFinite(rot) || rot < 0 || rot > 1) {
				throw new RangeError('Rotation damping must be between 0 and 1.');
			}
			if (!Number.isFinite(vel) || vel < 0 || vel > 1) {
				throw new RangeError('Velocity damping must be between 0 and 1.');
			}

			this.damping = { rotation: rot, velocity: vel };
		}

		update() {
			if (!this.ngons || this.ngons.length === 0) return;

			// apply rotation only if rotation velocity is significant
			if (this.rotVel.mag() > 0.0001) { // when negligible, skip rotation to avoid jitter
				this.applyRotation(this.rotVel);
			}

			// apply physics
			this.acc.add(this.applyGravity);
			this.vel.add(this.acc);
			this.translate(this.vel);

			// calculate bounding box after translation and rotation
			this.genBbox();

			// dampen rotation and velocity to simulate friction and air resistance
			this.rotVel.mult(this.damping.rotation);
			this.vel.mult(this.damping.velocity);
			this.acc.mult(0);

		}

		applyRotation(rVel) {
			// rotate thru center of bounding box
			let c = this.bbox.center;

			for (const ngon of this.ngons) {
				for (const pt of ngon) {
					// all pts are rotated around the center of the bounding box
					pt.sub(c);

					// rotate axis
					if (rVel.x !== 0) {
						let y = pt.y, z = pt.z;
						pt.y = y * cos(rVel.x) - z * sin(rVel.x);
						pt.z = y * sin(rVel.x) + z * cos(rVel.x);
					}
					if (rVel.y !== 0) {
						let x = pt.x, z = pt.z;
						pt.x = x * cos(rVel.y) + z * sin(rVel.y);
						pt.z = -x * sin(rVel.y) + z * cos(rVel.y);
					}
					if (rVel.z !== 0) {
						let x = pt.x, y = pt.y;
						pt.x = x * cos(rVel.z) - y * sin(rVel.z);
						pt.y = x * sin(rVel.z) + y * cos(rVel.z);
					}

					// move back to original position
					pt.add(c);
				}
			}
		}

		translate(d) {
			for (const ngon of this.ngons) {
				for (const pt of ngon) pt.add(d);
			}
			if (this.bbox) {
				this.bbox.min.add(d);
				this.bbox.max.add(d);
				this.bbox.center.add(d);
			}
		}

		scale(f, center = null) {
			if (!Number.isFinite(f) || f <= 0) {
				throw new RangeError('Scale factor must be a positive finite number.');
			}
			if (!this.bbox) {
				throw new RangeError('Cannot scale a shape without geometry.');
			}

			const pivot = center === null
				? this.bbox.center.copy()
				: Number.isFinite(center.x) && Number.isFinite(center.y) && Number.isFinite(center.z)
					? createVector(center.x, center.y, center.z)
					: null;
			if (!pivot) {
				throw new TypeError('Scale center must be null or have finite x, y, and z coordinates.');
			}

			for (const ngon of this.ngons) {
				for (const pt of ngon) {
					pt.sub(pivot).mult(f).add(pivot);
				}
			}
			this.genBbox();
		}

		explode(originVec, force = 5.0) {
			if (!this.ngons || this.ngons.length === 0) return;
			let dir = p5.Vector.sub(this.bbox.center, originVec);
			dir.normalize();
			this.vel.add(p5.Vector.mult(dir, force));
			this.rotVel = createVector(random(-0.1, 0.1) * force, random(-0.1, 0.1) * force, random(-0.1, 0.1) * force);
		}

		orientOutward() {
			// Signed volume determines global winding for closed, consistently wound meshes.
			let signedVolume = 0;
			for (const ngon of this.ngons) {
				for (let i = 1; i < ngon.length - 1; i++) {
					const triangleNormal = p5.Vector.cross(ngon[i], ngon[i + 1]);
					signedVolume += p5.Vector.dot(ngon[0], triangleNormal);
				}
			}

			if (signedVolume < 0) {
				for (const ngon of this.ngons) ngon.reverse();
			}
		}

		genBbox() {
			if (!this.ngons || this.ngons.length === 0) return;

			const INFITY = 999999999;
			let minVec = createVector(INFITY, INFITY, INFITY);
			let maxVec = createVector(-INFITY, -INFITY, -INFITY);
			for (const ngon of this.ngons) {
				for (const pt of ngon) {
					if (pt.x < minVec.x) minVec.x = pt.x;
					if (pt.y < minVec.y) minVec.y = pt.y;
					if (pt.z < minVec.z) minVec.z = pt.z;
					if (pt.x > maxVec.x) maxVec.x = pt.x;
					if (pt.y > maxVec.y) maxVec.y = pt.y;
					if (pt.z > maxVec.z) maxVec.z = pt.z;
				}
			}
			this.bbox = {
				min: minVec,
				max: maxVec,
				center: createVector((minVec.x + maxVec.x) * 0.5, (minVec.y + maxVec.y) * 0.5, (minVec.z + maxVec.z) * 0.5),
				dim: createVector(maxVec.x - minVec.x, maxVec.y - minVec.y, maxVec.z - minVec.z)
			};
		}

	}

	class Scene3D {

		constructor(shapes = [], w = 400, h = 400, cx = w/2, cy = h/2) {
			this.shapes = shapes;
			this.w = w;
			this.h = h;
			this.off = createVector(cx, cy, 0);
			
			this.sze = min(w, h) * 0.5;
			this.cam = { 
				pos: createVector(0, 0, -2e3), 
				target: createVector(0, 0, 0),
				up: createVector(0, 1, 0),
				fov: 25,
				zoom: 1.2
			};
		}

		setCam(cam) {
			if (!cam || !cam.pos) {
				throw new TypeError('Camera settings must include a pos vector.');
			}
			this.cam = {
				pos: cam.pos.copy ? cam.pos.copy() : cam.pos,
				target: cam.target
					? (cam.target.copy ? cam.target.copy() : cam.target)
					: createVector(0, 0, 0),
				up: cam.up
					? (cam.up.copy ? cam.up.copy() : cam.up)
					: createVector(0, 1, 0),
				fov: cam.fov === undefined ? 45 : cam.fov,
				zoom: cam.zoom === undefined ? 1.2 : cam.zoom
			};
		}

		getViewportSize() {
			const viewportSize = Math.min(this.w, this.h);
			if (!Number.isFinite(viewportSize) || viewportSize <= 0) {
				throw new RangeError('Scene width and height must be positive finite numbers.');
			}
			return viewportSize;
		}
		
		update() {
			for (const sh of this.shapes) {
				sh.update();
			}
		}

		draw() {
			this.drawHiddenLine();
		}

		drawBasic() {
			const viewportSize = this.getViewportSize();
			for (const sh of this.shapes) {
				sh.drawPrj(this.off, this.cam, viewportSize);
			}
		}

		drawHiddenLine({ render = true } = {}) {
			const camera = this.cam;
			const viewportSize = this.getViewportSize();

			const nearPlane = 0.1;
			const fov = camera.fov === undefined ? 45 : camera.fov;
			const zoom = camera.zoom === undefined ? 2 : camera.zoom;
			const focalLength = (viewportSize / 2) / Math.tan(radians(fov) / 2) * zoom;
			const cameraPos = camera.pos;
			const cameraTarget = camera.target || createVector(0, 0, 0);
			const cameraUp = camera.up || createVector(0, 1, 0);
			const cameraForward = p5.Vector.sub(cameraTarget, cameraPos);
			if (cameraForward.magSq() < 1e-12) cameraForward.set(0, 0, 1);
			cameraForward.normalize();
			let cameraRight = p5.Vector.cross(cameraUp, cameraForward);
			if (cameraRight.magSq() < 1e-12) cameraRight = createVector(1, 0, 0);
			cameraRight.normalize();
			const cameraScreenUp = p5.Vector.cross(cameraForward, cameraRight).normalize();
			const cameraDepth = point => p5.Vector.sub(point, cameraPos).dot(cameraForward);
			const shapeData = this.shapes.map(shape => {
				shape.lastPlotterData = { front: [], back: [], intersections: [] };
				return { shape, edges: [], edgeKeys: new Set(), intersectionKeys: new Set() };
			});
			const triangles = [];
			const geometryTriangles = [];

			const interpolate = (a, b, t) => createVector(
				a.x + (b.x - a.x) * t,
				a.y + (b.y - a.y) * t,
				a.z + (b.z - a.z) * t
			);
			const clipPolygon = polygon => {
				const clipped = [];
				for (let i = 0; i < polygon.length; i++) {
					const p1 = polygon[i];
					const p2 = polygon[(i + 1) % polygon.length];
					const d1 = cameraDepth(p1);
					const d2 = cameraDepth(p2);
					const inside1 = d1 >= nearPlane;
					const inside2 = d2 >= nearPlane;

					if (inside1 && inside2) {
						clipped.push(p2);
					} else if (inside1 && !inside2) {
						clipped.push(interpolate(p1, p2, (nearPlane - d1) / (d2 - d1)));
					} else if (!inside1 && inside2) {
						clipped.push(interpolate(p1, p2, (nearPlane - d1) / (d2 - d1)), p2);
					}
				}
				return clipped;
			};
			const clipSegment = (start, end) => {
				const d1 = cameraDepth(start);
				const d2 = cameraDepth(end);
				if (d1 < nearPlane && d2 < nearPlane) return null;
				if (d1 < nearPlane) {
					start = interpolate(start, end, (nearPlane - d1) / (d2 - d1));
				} else if (d2 < nearPlane) {
					end = interpolate(start, end, (nearPlane - d1) / (d2 - d1));
				}
				return [start, end];
			};
			const project = point => {
				const relative = p5.Vector.sub(point, cameraPos);
				const depth = relative.dot(cameraForward);
				return {
					x: this.off.x + relative.dot(cameraRight) * focalLength / depth,
					y: this.off.y + relative.dot(cameraScreenUp) * focalLength / depth,
					depth
				};
			};
			const pointKey = point => `${point.x.toFixed(5)},${point.y.toFixed(5)},${point.z.toFixed(5)}`;
			const cross2D = (ax, ay, bx, by) => ax * by - ay * bx;
			const addProjectedEdge = (shapeDataItem, start, end) => {
				const clippedEdge = clipSegment(start, end);
				if (!clippedEdge) return;

				const key1 = pointKey(clippedEdge[0]);
				const key2 = pointKey(clippedEdge[1]);
				const edgeKey = key1 < key2 ? `${key1}|${key2}` : `${key2}|${key1}`;
				if (shapeDataItem.intersectionKeys.has(edgeKey)) return;
				shapeDataItem.intersectionKeys.add(edgeKey);

				const a = project(clippedEdge[0]);
				const b = project(clippedEdge[1]);
				if (Math.hypot(b.x - a.x, b.y - a.y) > 1e-8) {
					shapeDataItem.edges.push({ a, b, intersection: true });
				}
			};
			const pointInTriangle3D = (point, triangle) => {
				const [a, b, c] = triangle;
				const v0 = p5.Vector.sub(c, a);
				const v1 = p5.Vector.sub(b, a);
				const v2 = p5.Vector.sub(point, a);
				const dot00 = v0.dot(v0);
				const dot01 = v0.dot(v1);
				const dot02 = v0.dot(v2);
				const dot11 = v1.dot(v1);
				const dot12 = v1.dot(v2);
				const denominator = dot00 * dot11 - dot01 * dot01;
				if (Math.abs(denominator) < 1e-12) return false;

				const u = (dot11 * dot02 - dot01 * dot12) / denominator;
				const v = (dot00 * dot12 - dot01 * dot02) / denominator;
				return u >= -1e-8 && v >= -1e-8 && u + v <= 1 + 1e-8;
			};
			const triangleIntersectionSegment = (triangleA, triangleB) => {
				const normalA = p5.Vector.cross(
					p5.Vector.sub(triangleA[1], triangleA[0]),
					p5.Vector.sub(triangleA[2], triangleA[0])
				);
				const normalB = p5.Vector.cross(
					p5.Vector.sub(triangleB[1], triangleB[0]),
					p5.Vector.sub(triangleB[2], triangleB[0])
				);
				const normalAMagnitude = normalA.mag();
				const normalBMagnitude = normalB.mag();
				if (normalAMagnitude < 1e-10 || normalBMagnitude < 1e-10) return null;

				const parallelism = p5.Vector.cross(normalA, normalB).mag() /
					(normalAMagnitude * normalBMagnitude);
				if (parallelism < 1e-8) return null;

				const tolerance = 1e-6;
				const points = [];
				const addUniquePoint = point => {
					if (!points.some(existing => p5.Vector.dist(existing, point) < 1e-5)) {
						points.push(point);
					}
				};
				const collectIntersections = (source, target, targetNormal, normalMagnitude) => {
					for (let i = 0; i < 3; i++) {
						const start = source[i];
						const end = source[(i + 1) % 3];
						const startDistance = p5.Vector.dot(
							p5.Vector.sub(start, target[0]), targetNormal
						) / normalMagnitude;
						const endDistance = p5.Vector.dot(
							p5.Vector.sub(end, target[0]), targetNormal
						) / normalMagnitude;

						if (Math.abs(startDistance) <= tolerance && pointInTriangle3D(start, target)) {
							addUniquePoint(start);
						}
						if (Math.abs(endDistance) <= tolerance && pointInTriangle3D(end, target)) {
							addUniquePoint(end);
						}
						if ((startDistance < -tolerance && endDistance > tolerance) ||
							(startDistance > tolerance && endDistance < -tolerance)) {
							const t = startDistance / (startDistance - endDistance);
							const intersection = interpolate(start, end, t);
							if (pointInTriangle3D(intersection, target)) addUniquePoint(intersection);
						}
					}
				};

				collectIntersections(triangleA, triangleB, normalB, normalBMagnitude);
				collectIntersections(triangleB, triangleA, normalA, normalAMagnitude);
				if (points.length < 2) return null;

				let farthestPair = null;
				let farthestDistance = 0;
				for (let i = 0; i < points.length; i++) {
					for (let j = i + 1; j < points.length; j++) {
						const distance = p5.Vector.dist(points[i], points[j]);
						if (distance > farthestDistance) {
							farthestDistance = distance;
							farthestPair = [points[i], points[j]];
						}
					}
				}
				return farthestDistance > tolerance ? farthestPair : null;
			};

			for (let shapeIndex = 0; shapeIndex < shapeData.length; shapeIndex++) {
				const { shape, edges, edgeKeys } = shapeData[shapeIndex];
				for (const face of shape.ngons) {
					if (face.length < 2) continue;

					for (let i = 1; i < face.length - 1; i++) {
						geometryTriangles.push({
							triangle: [face[0], face[i], face[i + 1]],
							shapeIndex
						});
					}

					const clippedFace = clipPolygon(face);
					if (clippedFace.length >= 3) {
						const projectedFace = clippedFace.map(project);
						for (let i = 1; i < projectedFace.length - 1; i++) {
							const triangle = [projectedFace[0], projectedFace[i], projectedFace[i + 1]];
							const area = cross2D(
								triangle[1].x - triangle[0].x,
								triangle[1].y - triangle[0].y,
								triangle[2].x - triangle[0].x,
								triangle[2].y - triangle[0].y
							);
							if (Math.abs(area) > 1e-8) triangles.push(triangle);
						}
					}

					for (let i = 0; i < face.length; i++) {
						const clippedEdge = clipSegment(face[i], face[(i + 1) % face.length]);
						if (!clippedEdge) continue;

						const key1 = pointKey(clippedEdge[0]);
						const key2 = pointKey(clippedEdge[1]);
						const edgeKey = key1 < key2 ? `${key1}|${key2}` : `${key2}|${key1}`;
						if (edgeKeys.has(edgeKey)) continue;
						edgeKeys.add(edgeKey);

						const a = project(clippedEdge[0]);
						const b = project(clippedEdge[1]);
						if (Math.hypot(b.x - a.x, b.y - a.y) > 1e-8) edges.push({ a, b });
					}
				}
			}

			for (let i = 0; i < geometryTriangles.length; i++) {
				const triangleA = geometryTriangles[i];
				for (let j = i + 1; j < geometryTriangles.length; j++) {
					const triangleB = geometryTriangles[j];
					if (triangleA.shapeIndex === triangleB.shapeIndex) continue;

					const intersection = triangleIntersectionSegment(triangleA.triangle, triangleB.triangle);
					if (intersection) {
						addProjectedEdge(shapeData[triangleA.shapeIndex], intersection[0], intersection[1]);
					}
				}
			}

			const triangleInverseDepthAt = (point, triangle) => {
				const [a, b, c] = triangle;
				const v0x = b.x - a.x, v0y = b.y - a.y;
				const v1x = c.x - a.x, v1y = c.y - a.y;
				const v2x = point.x - a.x, v2y = point.y - a.y;
				const d00 = v0x * v0x + v0y * v0y;
				const d01 = v0x * v1x + v0y * v1y;
				const d02 = v0x * v2x + v0y * v2y;
				const d11 = v1x * v1x + v1y * v1y;
				const d12 = v1x * v2x + v1y * v2y;
				const denominator = d00 * d11 - d01 * d01;
				if (Math.abs(denominator) < 1e-12) return null;

				const weightB = (d11 * d02 - d01 * d12) / denominator;
				const weightC = (d00 * d12 - d01 * d02) / denominator;
				const weightA = 1 - weightB - weightC;
				if (weightA < -1e-8 || weightB < -1e-8 || weightC < -1e-8) return null;

				return weightA / a.depth + weightB / b.depth + weightC / c.depth;
			};
			const edgePointAt = (edge, t) => ({
				x: edge.a.x + (edge.b.x - edge.a.x) * t,
				y: edge.a.y + (edge.b.y - edge.a.y) * t
			});
			const edgeInverseDepthAt = (edge, t) => (1 - t) / edge.a.depth + t / edge.b.depth;
			const segmentIntersectionParameter = (edge, c, d) => {
				const rx = edge.b.x - edge.a.x, ry = edge.b.y - edge.a.y;
				const sx = d.x - c.x, sy = d.y - c.y;
				const denominator = cross2D(rx, ry, sx, sy);
				if (Math.abs(denominator) < 1e-10) return null;

				const qx = c.x - edge.a.x, qy = c.y - edge.a.y;
				const t = cross2D(qx, qy, sx, sy) / denominator;
				const u = cross2D(qx, qy, rx, ry) / denominator;
				if (t > 1e-8 && t < 1 - 1e-8 && u >= -1e-8 && u <= 1 + 1e-8) return t;
				return null;
			};
			const uniqueSortedParameters = parameters => parameters
				.sort((a, b) => a - b)
				.filter((value, index, sorted) => index === 0 || value - sorted[index - 1] > 1e-8);

			for (const { shape, edges } of shapeData) {
				for (const edge of edges) {
					const boundaries = [0, 1];
					for (const triangle of triangles) {
						for (let i = 0; i < 3; i++) {
							const intersection = segmentIntersectionParameter(edge, triangle[i], triangle[(i + 1) % 3]);
							if (intersection !== null) boundaries.push(intersection);
						}
					}

					const initialBoundaries = uniqueSortedParameters(boundaries);
					const depthCrossings = [];
					for (let i = 0; i < initialBoundaries.length - 1; i++) {
						const t0 = initialBoundaries[i], t1 = initialBoundaries[i + 1];
						const midpoint = edgePointAt(edge, (t0 + t1) * 0.5);
						for (const triangle of triangles) {
							if (triangleInverseDepthAt(midpoint, triangle) === null) continue;
							const inverseDepth0 = triangleInverseDepthAt(edgePointAt(edge, t0), triangle);
							const inverseDepth1 = triangleInverseDepthAt(edgePointAt(edge, t1), triangle);
							if (inverseDepth0 === null || inverseDepth1 === null) continue;

							const difference0 = edgeInverseDepthAt(edge, t0) - inverseDepth0;
							const difference1 = edgeInverseDepthAt(edge, t1) - inverseDepth1;
							if (difference0 * difference1 < 0) {
								depthCrossings.push(t0 + (t1 - t0) * difference0 / (difference0 - difference1));
							}
						}
					}

					const parameters = uniqueSortedParameters(initialBoundaries.concat(depthCrossings));
					let previousGroup = null;
					for (let i = 0; i < parameters.length - 1; i++) {
						const t0 = parameters[i], t1 = parameters[i + 1];
						if (t1 - t0 < 1e-8) continue;
						const midpoint = edgePointAt(edge, (t0 + t1) * 0.5);
						const edgeDepth = 1 / edgeInverseDepthAt(edge, (t0 + t1) * 0.5);
						let nearestDepth = Infinity;

						for (const triangle of triangles) {
							const inverseDepth = triangleInverseDepthAt(midpoint, triangle);
							if (inverseDepth !== null && inverseDepth > 0) {
								nearestDepth = Math.min(nearestDepth, 1 / inverseDepth);
							}
						}

						const hidden = nearestDepth < edgeDepth - 1e-3;
						if (edge.intersection && hidden) {
							previousGroup = null;
							continue;
						}

						const target = edge.intersection
							? shape.lastPlotterData.intersections
							: hidden ? shape.lastPlotterData.back : shape.lastPlotterData.front;
						const endPoint = t => {
							const point = edgePointAt(edge, t);
							return createVector(point.x, point.y, 0);
						};

						if (previousGroup && previousGroup.hidden === hidden) {
							previousGroup.points.push(endPoint(t1));
						} else {
							const points = [endPoint(t0), endPoint(t1)];
							target.push(points);
							previousGroup = { hidden, points };
						}
					}
				}
			}

			if (render) {
				for (const { shape } of shapeData) shape.drawPlotterData();
			}
		}

		explode(origin, f = 1.5) {
			for (const sh of this.shapes) {
				sh.explode(origin, f);
			}
		}

		cutShapesWithPlane(size = this.sze) {
			if (!this.shapes || !this.shapes.length) return;

			// get center of all shapes in scene
			const centerShapes = createVector(0, 0, 0);
			for (const sh of this.shapes) centerShapes.add(sh.bbox.center);
			centerShapes.mult(1/this.shapes.length);

			// get plane around the center
			const planePoint = p5.Vector.random3D().mult(size / 2).add(centerShapes);
			const planeNorm = createVector(random(-1, 1), random(-1, 1), random(-1, 1));
			const plane = new Plane3D(planePoint, planeNorm);

			const newShapes = [];

			for (const sh of this.shapes) {
				const ngonsA = [];
				const ngonsB = [];
				const intersectionPoints = [];

				for (const ngon of sh.ngons) {
					const res = plane.clipPolygon(ngon);

					if (res.sideA.length >= 3) ngonsA.push(res.sideA);
					if (res.sideB.length >= 3) ngonsB.push(res.sideB);

					// Schnittpunkte für den "Deckel" finden
					for (let i = 0; i < ngon.length; i++) {
						const p1 = ngon[i];
						const p2 = ngon[(i + 1) % ngon.length];
						const inter = plane.lineIntersection(p1, p2);
						if (inter) intersectionPoints.push(inter);
					}
				}

				// Loch schließen (Capping)
				if (intersectionPoints.length >= 3) {
					const uniquePts = plane.uniquePoints(intersectionPoints);
					if (uniquePts.length >= 3) {
						plane.sortPoints(uniquePts);

						// sortPoints follows the plane normal, so the positive side needs the reverse winding
						ngonsA.push([...uniquePts].reverse());
						ngonsB.push([...uniquePts]);
					}
				}

				if (ngonsA.length) {
					let shA = new Shape3D(ngonsA, sh.clr);
					newShapes.push(shA);
				}
				if (ngonsB.length) {
					let shB = new Shape3D(ngonsB, sh.clr);
					newShapes.push(shB);
				}
			}
			this.shapes = newShapes;
		} // cut with plane

		toSVG(sceneIndex = 0) {
			let svg = `<g id="scene-${sceneIndex}">\n`;
			for (let shapeIndex = 0; shapeIndex < this.shapes.length; shapeIndex++) {
				svg += this.shapes[shapeIndex].toSVG(shapeIndex);
			}
			svg += '</g>\n';
			return svg;
		}

		gravShapes() {
			let minY = 999999999, maxY = -999999999;
			for (const sh of this.shapes) {
				if (sh.bbox && sh.bbox.center) {
					if (sh.bbox.center.y < minY) minY = sh.bbox.center.y;
					if (sh.bbox.center.y > maxY) maxY = sh.bbox.center.y;
				}
			}
			for (const sh of this.shapes) {
				const gr_y = map(sh.bbox.center.y, minY, maxY, 0.1, 0.2);
				sh.setGravity(createVector(0, gr_y, 0));
			}
		}

	}

	class SVG {
		static scenesToSVG(sceneOrScenes, width, height) {
			const scenes = Array.isArray(sceneOrScenes) ? sceneOrScenes : [sceneOrScenes];
			const sceneSVG = scenes.map((scene, index) => {
				scene.drawHiddenLine({ render: false });
				return scene.toSVG(index);
			}).join('');
			return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">\n` +
				'<rect width="100%" height="100%" fill="white"/>\n' +
				sceneSVG +
				'</svg>\n';
		}

		static downloadSVGFile(svgContent, fileName) {
			if (!fileName) {
				const now = new Date();
				const hours = String(now.getHours()).padStart(2, '0');
				const minutes = String(now.getMinutes()).padStart(2, '0');
				fileName = `plotter_export_${hours}${minutes}.svg`;
			}

			const blob = new Blob([svgContent], { type: 'image/svg+xml' });
			const url = URL.createObjectURL(blob);
			const link = document.createElement('a');
			link.download = fileName;
			link.href = url;
			document.body.appendChild(link);
			link.click();
			document.body.removeChild(link);
			setTimeout(() => URL.revokeObjectURL(url), 1000);
		}
	}

	exports.Plane3D = Plane3D;
	exports.SVG = SVG;
	exports.Scene3D = Scene3D;
	exports.Shape3D = Shape3D;

	return exports;

})({});
