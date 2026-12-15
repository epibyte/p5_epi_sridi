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

export default Plane3D;