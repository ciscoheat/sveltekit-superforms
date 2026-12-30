import { traversePath, traversePaths, type PathData } from '#lib/traversal.js';

function eqSet(xs: Set<unknown>, ys: Set<unknown>) {
	return xs === ys || (xs.size === ys.size && [...xs].every((x) => ys.has(x)));
}

/**
 * The version of comparePaths that looks up every path from the root.
 * Slow but simple, so it's used as the expected result in tests, and as the baseline in benchmarks.
 */
export function comparePathsReference(newObj: unknown, oldObj: unknown) {
	const diffPaths = new Map<string, (string | number | symbol)[]>();

	function builtInDiff(one: Date | Set<unknown> | File, other: Date | Set<unknown> | File) {
		if (one instanceof Date && other instanceof Date && one.getTime() !== other.getTime())
			return true;
		if (one instanceof Set && other instanceof Set && !eqSet(one, other)) return true;
		if (one instanceof File && other instanceof File && one !== other) return true;
		return false;
	}

	function isBuiltin(data: unknown): data is Date | Set<unknown> | File {
		return data instanceof Date || data instanceof Set || data instanceof File;
	}

	function checkPath(data: PathData, compareTo: object) {
		const otherData = compareTo ? traversePath(compareTo, data.path) : undefined;

		function addDiff() {
			diffPaths.set(data.path.join(' '), data.path);
			return 'skip';
		}

		if (isBuiltin(data.value)) {
			if (!isBuiltin(otherData?.value) || builtInDiff(data.value, otherData.value)) {
				return addDiff();
			}
		}

		if (data.isLeaf) {
			if (!otherData || data.value !== otherData.value) {
				addDiff();
			}
		}
	}

	traversePaths(newObj as object, (data) => checkPath(data, oldObj as object));
	traversePaths(oldObj as object, (data) => checkPath(data, newObj as object));

	const output = Array.from(diffPaths.values());
	output.sort((a, b) => a.length - b.length);
	return output;
}
