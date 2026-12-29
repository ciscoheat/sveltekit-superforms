/* eslint-disable @typescript-eslint/no-explicit-any */

export type PathData = {
	parent: any;
	key: string;
	value: any;
	path: (string | number | symbol)[];
	isLeaf: boolean;
	set: (value: any) => 'skip';
};

function setPath<T extends object>(parent: T, key: keyof T, value: any) {
	// Prevent prototype injection
	if (key === '__proto__' || key === 'prototype') {
		throw new Error("Cannot set an object's `__proto__` or `prototype` property");
	}

	parent[key] = value;
	return 'skip' as const;
}

function isInvalidPath(originalPath: (string | number | symbol)[], pathData: PathData) {
	return (
		pathData.value !== undefined &&
		typeof pathData.value !== 'object' &&
		pathData.path.length < originalPath.length
	);
}

export function pathExists<T extends object>(
	obj: T,
	path: (string | number | symbol)[],
	options: {
		value?: (value: unknown) => boolean;
		modifier?: (data: PathData) => undefined | unknown | void;
	} = {}
): PathData | undefined {
	if (!options.modifier) {
		options.modifier = (pathData) => (isInvalidPath(path, pathData) ? undefined : pathData.value);
	}

	const exists = traversePath(obj, path, options.modifier);
	if (!exists) return undefined;

	if (options.value === undefined) return exists;
	return options.value(exists.value) ? exists : undefined;
}

export function traversePath<T extends object>(
	obj: T,
	realPath: (string | number | symbol)[],
	modifier?: (data: PathData) => undefined | unknown | void
): PathData | undefined {
	if (!realPath.length) return undefined;

	// Prevent prototype injection
	if (realPath.includes('__proto__') || realPath.includes('prototype')) {
		throw new Error("Cannot set an object's `__proto__` or `prototype` property");
	}

	const path = [realPath[0]];

	let parent = obj;

	while (parent && path.length < realPath.length) {
		const key = path[path.length - 1] as keyof typeof parent;

		const value = modifier
			? modifier({
					parent,
					key: String(key),
					value: parent[key],
					path: path.map((p) => String(p)),
					isLeaf: false,
					set: (v) => setPath(parent, key, v)
				})
			: parent[key];

		if (value === undefined) return undefined;
		else parent = value as T;

		path.push(realPath[path.length]);
	}

	if (!parent) return undefined;

	const key = realPath[realPath.length - 1];
	return {
		parent,
		key: String(key),
		value: parent[key as keyof typeof parent],
		path: realPath.map((p) => String(p)),
		isLeaf: true,
		set: (v) => setPath(parent, key as keyof typeof parent, v)
	};
}

type TraverseStatus = 'abort' | 'skip' | unknown | void;

export function traversePaths<T extends object>(
	parent: T,
	modifier: (data: PathData) => TraverseStatus,
	path: (string | number | symbol)[] = []
): TraverseStatus {
	for (const key in parent) {
		const value = parent[key] as any;
		const isLeaf = value === null || typeof value !== 'object';

		const pathData: PathData = {
			parent,
			key,
			value,
			path: path.concat([key]), // path.map(String).concat([key])
			isLeaf,
			set: (v) => setPath(parent, key, v)
		};

		const status = modifier(pathData);

		if (status === 'abort') return status;
		else if (status === 'skip') continue;
		else if (!isLeaf) {
			const status = traversePaths(value, modifier, pathData.path as any);
			if (status === 'abort') return status;
		}
	}
}

// Thanks to https://stackoverflow.com/a/31129384/70894
function eqSet(xs: Set<unknown>, ys: Set<unknown>) {
	return xs === ys || (xs.size === ys.size && [...xs].every((x) => ys.has(x)));
}

/**
 * Compare two objects and return the differences as paths.
 */
export function comparePaths(newObj: unknown, oldObj: unknown) {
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

	const parentPath: string[] = [];

	// Traverse both objects together, looking up every path from the root is slow for large forms.
	function compare(data: any, other: any) {
		for (const key in data) {
			// Prevent prototype injection
			if (newObj && oldObj && (key === '__proto__' || key === 'prototype')) {
				throw new Error("Cannot set an object's `__proto__` or `prototype` property");
			}

			const value = data[key];
			const otherValue = other ? other[key] : undefined;
			const isLeaf = value === null || typeof value !== 'object';

			const isDiff = isLeaf
				? !other || value !== otherValue
				: isBuiltin(value) && (!isBuiltin(otherValue) || builtInDiff(value, otherValue));

			if (isDiff) {
				const path = [...parentPath, key];
				diffPaths.set(path.join(' '), path);
			} else if (!isLeaf) {
				parentPath.push(key);
				compare(value, otherValue);
				parentPath.pop();
			}
		}
	}

	compare(newObj, oldObj);
	compare(oldObj, newObj);

	// Need to sort the list so the shortest paths comes first
	const output = Array.from(diffPaths.values());
	output.sort((a, b) => a.length - b.length);
	return output;
}

export function setPaths(
	obj: Record<string, unknown>,
	paths: (string | number | symbol)[][],
	value:
		| NonNullable<unknown>
		| ((path: (string | number | symbol)[], data: PathData) => unknown)
		| null
		| undefined
) {
	const isFunction = typeof value === 'function';

	for (const path of paths) {
		const leaf = traversePath(obj, path, ({ parent, key, value }) => {
			if (value === undefined || typeof value !== 'object') {
				// If a previous check tainted the node, but the search goes deeper,
				// so it needs to be replaced with a (parent) node
				parent[key] = {};
			}
			return parent[key];
		});
		if (leaf) {
			// Prevent prototype injection
			if (leaf.key === '__proto__' || leaf.key === 'prototype') {
				throw new Error("Cannot set an object's `__proto__` or `prototype` property");
			}
			leaf.parent[leaf.key] = isFunction ? value(path, leaf) : value;
		}
	}
}
