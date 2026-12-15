import Plane3D from './Plane3D.js';
import Shape3D from './Shape3D.js';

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
			pos: createVector(0, 0, -2000), 
			fov: 25,
			zoom: 1.2
		}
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
		push()
		noFill();
		stroke("darkred")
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

export default Scene3D;