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
				sideA: sideA.filter(Boolean),
				sideB: sideB.filter(Boolean)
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
			// Tiefe Kopie, um Referenzfehler zu vermeiden
			this.ngons = ngons.map(ngon => ngon.map(pt => pt.copy()));
			this.clr = clr;

			// Physik & Rotation (unverändert)
			this.vel = createVector(0, 0, 0);
			this.acc = createVector(0, 0, 0);
			this.applyGravity = createVector(0, 0, 0);
			this.rot = createVector(0, 0, 0);
			this.rotVel = createVector(0, 0, 0);

			this.genBbox();
		}

		drawPlotterData() {
			// console.log(this.lastPlotterData); noLoop();
			push();
			noFill();
			
			stroke(128);
			strokeWeight(1);
			drawingContext.setLineDash([2, 3]);
			this.drawFaces(this.lastPlotterData.back);
			drawingContext.setLineDash([]);
			
			stroke(32);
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

		toSVG(shapeIndex = 0) {
			let svg = ` <g id="shape-${shapeIndex}" fill="none" stroke="black">\n`;

			if (this.lastPlotterData) {
				const appendPaths = (paths, attributes) => {
					svg += `  <g ${attributes}>\n`;
					for (const path of paths) {
						const d = this.pointsToSVGPath(path);
						svg += `   <path d="${d}" />\n`;
					}
					svg += '  </g>\n';
				};

				appendPaths(this.lastPlotterData.front, 'id="fg-lines" fill="none" stroke="black" stroke-width="1.2"');
				appendPaths(this.lastPlotterData.back, 'id="bg-lines" fill="none" stroke="black" stroke-width="0.5" stroke-dasharray="2,2" opacity="0.4"');
			}

			svg += ' </g>\n';
			return svg;
		}
		drawPrj(off, { pos, fov = 45, zoom = 2 }, viewportSize) {
			push();
			// translate(off.x, off.y)

			this.lastPlotterData = {
				front: [], back: []
			};

			this.enforceOutwardFaceOrder();
			for (let ngon of this.ngons) {
				// 1. Umwandeln in 2D Screen-Koordinaten
				const pts2D = this.camPrj(pos, ngon, fov, zoom, viewportSize).map((p) => p5.Vector.add(p, off));
				// console.log("Shape3D.drawPrj()", ngon, pts2D); noLoop();
				// let pts2D = ngon.map(pt => getScreenCoords(pt));

				// 2. Shoelace-Algorithmus (Flächeninhalt im 2D Raum)
				let area2D = 0;
				for (let i = 0; i < pts2D.length; i++) {
					let j = (i + 1) % pts2D.length;
					area2D += (pts2D[i].x * pts2D[j].y) - (pts2D[j].x * pts2D[i].y);
				}
				let fullPath = [...pts2D, pts2D[0].copy()];

				if (area2D > 0) {
					this.lastPlotterData.front.push(fullPath);
				} else {
					this.lastPlotterData.back.push(fullPath);
				}
			}

			this.drawPlotterData();

			pop();
		}
		drawPolys(polys) {
			// console.log("drawPolys()", polys);
			for (const poly of polys) {
				beginShape();
				for (const p of poly) vertex(p.x, p.y);
				endShape();
			}
		}
		camPrj(cam, pts, fov = 45, zoom = 1.0, viewportSize) {
	    if (!Number.isFinite(viewportSize) || viewportSize <= 0) {
	        throw new RangeError('viewportSize must be a positive finite number.');
	    }

	    const prj = [];
	    
	    const d = (viewportSize / 2) / Math.tan(radians(fov) / 2) * zoom;

	    for (let p of pts) {
	        // The distance from the camera to the point
	        const relativeZ = p.z - cam.z;

	        // Important: If relativeZ is 0 or negative, the point is 
	        // behind the camera lens and cannot be projected.
	        if (relativeZ <= 0.1) continue; 

	        // Project X and Y
	        // We subtract cam.x/y to get the position relative to the camera
	        let x = ((p.x - cam.x) * d) / relativeZ;
	        let y = ((p.y - cam.y) * d) / relativeZ;

	        // Offset the result so (0,0) is in the center of your plotter area
	        // x += width / 2;
	        // y += height / 2;

	        prj.push(createVector(x, y, p.z));
	    }
	    return prj;
	}

		setGravity(g) {
			this.applyGravity = g.copy();
		}

		update() {
			if (!this.ngons || this.ngons.length === 0) return;

			// 1. Rotation berechnen (muss VOR der Translation passieren)
			if (this.rotVel.mag() > 0.0001) { // Nur wenn nötig
				this.applyRotation(this.rotVel);
			}

			// apply physics
			this.acc.add(this.applyGravity);
			this.vel.add(this.acc);
			this.translate(this.vel);

			// 3. WICHTIG: Die Bounding Box muss nach jeder Rotation/Translation neu berechnet werden!
			this.genBbox();

			// Dämpfung 
			this.rotVel.mult(0.98);
			this.vel.mult(0.99);
			this.acc.mult(0);

			this.enforceOutwardFaceOrder();
		}

		applyRotation(rVel) {
			// Wir müssen um den Mittelpunkt des Objekts rotieren!
			let c = this.bbox.center;

			for (const ngon of this.ngons) {
				for (const pt of ngon) {
					// 1. Punkt zum Ursprung (0,0,0) verschieben (relativ zum Center)
					pt.sub(c);

					// 2. Nacheinander um alle Achsen rotieren
					if (rVel.x !== 0) {
						// this.rotateAxis(pt, rVel.x, 'x');
						let y = pt.y, z = pt.z;
						pt.y = y * cos(rVel.x) - z * sin(rVel.x);
						pt.z = y * sin(rVel.x) + z * cos(rVel.x);
					}
					if (rVel.y !== 0) {
						// this.rotateAxis(pt, rVel.y, 'y');
						let x = pt.x, z = pt.z;
						pt.x = x * cos(rVel.y) + z * sin(rVel.y);
						pt.z = -x * sin(rVel.y) + z * cos(rVel.y);
					}
					if (rVel.z !== 0) {
						// this.rotateAxis(pt, rVel.z, 'z');
						let x = pt.x, y = pt.y;
						pt.x = x * cos(rVel.z) - y * sin(rVel.z);
						pt.y = x * sin(rVel.z) + y * cos(rVel.z);
					}

					// 3. Punkt zurück verschieben
					pt.add(c);
				}
			}
		}
		rotateAxis_(v, angle, axis) {
			if (axis === 'x') {
				let y = v.y, z = v.z;
				v.y = y * cos(angle) - z * sin(angle);
				v.z = y * sin(angle) + z * cos(angle);
			} else if (axis === 'y') {
				let x = v.x, z = v.z;
				v.x = x * cos(angle) + z * sin(angle);
				v.z = -x * sin(angle) + z * cos(angle);
			} else if (axis === 'z') {
				let x = v.x, y = v.y;
				v.x = x * cos(angle) - y * sin(angle);
				v.y = x * sin(angle) + y * cos(angle);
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

		explode(originVec, force = 5.0) {
			if (!this.ngons || this.ngons.length === 0) return;
			let dir = p5.Vector.sub(this.bbox.center, originVec);
			dir.normalize();
			this.vel.add(p5.Vector.mult(dir, force));
			this.rotVel = createVector(random(-0.1, 0.1) * force, random(-0.1, 0.1) * force, random(-0.1, 0.1) * force);
		}

		enforceOutwardFaceOrder(dbg = false) {
			let center = this.bbox.center;

			for (let ngon of this.ngons) {
				if (ngon.length < 3) continue;

				// 1. Berechne die Normale der Fläche
				let v1 = p5.Vector.sub(ngon[1], ngon[0]);
				let v2 = p5.Vector.sub(ngon[2], ngon[0]);
				let n = v1.cross(v2);

				// 2. Vektor vom Schwerpunkt des Objekts zu einem Punkt der Fläche
				let toFace = p5.Vector.sub(ngon[0], center);

				// 3. Wenn die Normale nach INNEN zeigt (Winkel > 90° zum Zentrumsvektor),
				// drehen wir die Punktreihenfolge um.
				if (n.dot(toFace) < 0) {
					ngon.reverse();
					if (dbg) console.log("enforceOutwardFaceOrder(): reversed");
				}
			}
		}

		genBbox() {
			if (!this.ngons || this.ngons.length === 0) return;

			const INFITY = 999999999;
			let minVec = createVector(INFITY, INFITY, INFITY);
			let maxVec = createVector(-999999999, -999999999, -999999999);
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
			// 
			this.shapes = shapes;
			this.w = w;
			this.h = h;
			this.off = createVector(cx, cy, 0);
			this.cx = cx;
			this.cy = cy;
			
			this.SZE = min(w, h) * 0.5;
			this.cam = { 
				pos: createVector(0, 0, -2e3), 
				fov: 25,
				zoom: 1.2
			};
			// console.log(this);
		}

		setCam(cam) {
			this.cam = cam;
		}
		
		update() {
			for (const sh of this.shapes) {
				sh.update();
			}
		}

		draw() {
			push();
			noFill();
			stroke("darkred");
			strokeWeight(1);
			rectMode(CENTER);
			// rect(0, 0, this.w, this.h)
			const viewportSize = Math.min(this.w, this.h);
			for (const sh of this.shapes) {
				sh.drawPrj(this.off, this.cam, viewportSize);
			}
			pop();
		}

		explode(origin) {
			for (const sh of this.shapes) {
				sh.explode(origin, 1.5);
			}
		}

		cutShapesWithPlane(size = this.SZE) {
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

						// adding face on intersection points to close shape
						ngonsA.push([...uniquePts]);
						// for face B copy and reverse (for normal-direction)
						let revPts = [...uniquePts].reverse();
						ngonsB.push(revPts);
					}
				}

				// Am Ende der Funktion, wenn die Shapes erstellt werden:
				if (ngonsA.length) {
					let shA = new Shape3D(ngonsA, getDevColor(sh.clr));
					shA.enforceOutwardFaceOrder(); // <--- NEU
					newShapes.push(shA);
				}
				if (ngonsB.length) {
					let shB = new Shape3D(ngonsB, getRandomColor());
					shB.enforceOutwardFaceOrder(); // <--- NEU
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
			const sceneSVG = scenes.map((scene, index) => scene.toSVG(index)).join('');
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
