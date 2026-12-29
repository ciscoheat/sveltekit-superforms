import { assert, describe, expect, expectTypeOf, test } from 'vitest';
import { z } from 'zod/v3';
import { pathExists } from '#lib/traversal.js';
import { get, writable } from 'svelte/store';
import { superValidate } from '#lib/superValidate.js';
import { comparePaths, setPaths } from '#lib/traversal.js';
import { zod } from '#lib/adapters/zod.js';
import { fieldProxy } from '#lib/client/index.js';
import { comparePathsReference } from './comparePaths.reference.js';

const user = z.object({
	id: z.number().int().positive(),
	name: z.string().min(2),
	email: z.string().email().nullable(),
	tags: z
		.object({ name: z.string().min(1) })
		.array()
		.optional()
});

export const social = z.object({
	user,
	friends: user.array()
});

describe('Path traversals', () => {
	test('fieldProxy traverse', async () => {
		const schema = z.object({
			id: z.number().int().positive(),
			name: z.string().min(2),
			email: z.string().email().nullable(),
			tags: z
				.object({ name: z.string().min(1) })
				.nullable()
				.array()
				.optional()
		});

		const person: z.infer<typeof schema> = {
			id: 123,
			name: 'Test',
			email: 'test@example.com',
			tags: [{ name: 'tag1' }, { name: 'tag2' }]
		};

		const form = await superValidate(person, zod(schema));

		expectTypeOf(form.data).toMatchTypeOf(person);
		expectTypeOf(form.errors).toMatchTypeOf({});
		assert(form.valid);

		const store = writable(form.data);

		const proxy1 = fieldProxy(store, 'tags');
		const proxy2 = fieldProxy(store, 'tags[0]');
		const proxy3 = fieldProxy(store, 'tags[1].name');

		proxy3.set('tag2-proxy3');
		expect(get(store).tags?.[1]?.name).toEqual('tag2-proxy3');

		proxy2.set({ name: 'tag1-proxy2' });
		expect(get(store).tags?.[0]?.name).toEqual('tag1-proxy2');

		const tags = get(store).tags!;

		proxy1.set([tags[1], tags[0]]);

		expect(get(store)).toStrictEqual({
			id: 123,
			name: 'Test',
			email: 'test@example.com',
			tags: [{ name: 'tag2-proxy3' }, { name: 'tag1-proxy2' }]
		});

		const idProxy = fieldProxy(store, 'id');

		idProxy.update((id) => id + 1);

		expect(get(store).id).toEqual(124);
	});
});

describe('Path comparisons', () => {
	test('Basic path comparison', () => {
		const obj1 = {
			name: 'Obj1',
			tags: [{ name: 'tag1' }, { name: 'tag2' }],
			deep: {
				test: true
			}
		};

		const obj2 = {
			name: 'Obj2',
			tags: [{ name: 'tag1' }, { name: 'tag4' }]
		};

		expect(comparePaths(obj1, obj2)).toStrictEqual([
			['name'],
			['deep', 'test'],
			['tags', '1', 'name']
		]);
	});

	test('Paths with empty arrays', () => {
		const obj1 = {
			flavours: [],
			scoops: 1
		};

		const obj2 = {
			flavours: [],
			scoops: 1
		};

		expect(comparePaths(obj1, obj2)).toStrictEqual([]);
	});

	test('Paths with arrays', () => {
		const obj1 = {
			flavours: [],
			scoops: 1
		};

		const obj2 = {
			flavours: ['Mint choc chip'],
			scoops: 1
		};

		expect(comparePaths(obj1, obj2)).toStrictEqual([['flavours', '0']]);
	});

	test('Paths with different array values', () => {
		/*
      Array comparisons can unfortunately break the illusion that the form
      fields themselves are tainted.
      If you click on a checkbox to add an item, the array comparison will
      taint more than one field.
    */

		const obj1 = {
			flavours: ['Mint choc chip'],
			scoops: 1
		};

		const obj2 = {
			flavours: ['Cookies and cream', 'Mint choc chip'],
			scoops: 1
		};

		expect(comparePaths(obj1, obj2)).toStrictEqual([
			['flavours', '0'],
			['flavours', '1']
		]);
	});

	test('Paths with empty arrays', () => {
		const obj1 = { flavours: [] };
		const obj2 = { flavours: [] };

		expect(comparePaths(obj1, obj2)).toStrictEqual([]);
	});

	test('Paths with empty objects', () => {
		const obj1 = {};
		const obj2 = {};

		expect(comparePaths(obj1, obj2)).toStrictEqual([]);
	});

	test('Paths with built-in objects', () => {
		const obj1 = {
			images: [new File(['123456'], 'test.txt')]
		};

		const obj2 = {
			images: []
		};

		expect(comparePaths(obj1, obj2)).toStrictEqual([['images', '0']]);
		expect(comparePaths(obj2, obj1)).toStrictEqual([['images', '0']]);
	});

	const file = new File(['123456'], 'test.txt');
	const sameContent = new File(['123456'], 'test.txt');

	test.each<[string, unknown, unknown, string[][]]>([
		['equal dates', { a: new Date(1) }, { a: new Date(1) }, []],
		['different dates', { a: new Date(1) }, { a: new Date(2) }, [['a']]],
		['a date and a string', { a: new Date(1) }, { a: '1970-01-01' }, [['a']]],
		['equal sets', { a: new Set([1, 2]) }, { a: new Set([2, 1]) }, []],
		['different sets', { a: new Set([1, 2]) }, { a: new Set([1, 3]) }, [['a']]],
		['the same file', { a: file }, { a: file }, []],
		['different files', { a: file }, { a: sameContent }, [['a']]],
		['maps, which are not compared', { a: new Map([[1, 1]]) }, { a: new Map([[1, 2]]) }, []],
		['null and undefined', { a: null }, { a: undefined }, [['a']]],
		['undefined and a missing key', { a: undefined }, {}, []],
		['undefined inside a missing object', { a: { b: undefined } }, {}, [['a', 'b']]],
		['undefined inside null', { a: { b: undefined } }, { a: null }, [['a'], ['a', 'b']]],
		['a missing object', { a: { b: { c: 1 } } }, {}, [['a', 'b', 'c']]],
		['a missing empty object', { a: {} }, {}, []],
		['an object and a primitive', { a: { b: 1 } }, { a: 1 }, [['a'], ['a', 'b']]],
		['an array and a string with equal items', { a: ['x'] }, { a: 'x' }, [['a']]],
		['a removed array item', { a: [1, 2] }, { a: [1, 2, 3] }, [['a', '2']]],
		['NaN', { a: NaN }, { a: NaN }, [['a']]],
		['a missing root', { a: { b: 1 } }, undefined, [['a', 'b']]],
		[
			'shortest paths first',
			{ a: { b: { c: 1 } }, d: { e: 1 }, f: 1 },
			{},
			[['f'], ['d', 'e'], ['a', 'b', 'c']]
		]
	])('Paths with %s', (_, obj1, obj2, expected) => {
		expect(comparePaths(obj1, obj2)).toStrictEqual(expected);
		expect(new Set(comparePaths(obj2, obj1))).toStrictEqual(new Set(expected));
	});

	test.each(['__proto__', 'prototype'])(
		'Paths with a %s key should throw when both objects exist',
		(key) => {
			const obj = JSON.parse(`{ "a": { "${key}": 1 } }`);
			expect(() => comparePaths(obj, {})).toThrow('Cannot set an object');
			expect(() => comparePaths({}, obj)).toThrow('Cannot set an object');
			expect(comparePaths(obj, undefined)).toStrictEqual([['a', key]]);
		}
	);

	test('Paths with random objects should be the same as when looking up every path', () => {
		// Fixed seed, so a failing test can be repeated
		let seed = 1;
		const random = (max: number) => {
			seed = (seed * 48271) % 2147483647;
			return seed % max;
		};

		// 'a b' has the same joined path as b inside a, the others are properties of strings, sets and files
		const keys = ['a', 'b', 'a b', '0', 'size', 'length', 'name'];
		// prettier-ignore
		const values = [
			0, 1, '', 'a', 'ab', true, false, null, undefined, NaN, 1n, () => 1, file, sameContent,
			new Date(1), new Date(2), new Date(NaN), new Set(), new Set([1]), new Set([2]), new Map([[1, 1]])
		];

		const create = (depth: number): unknown => {
			const type = depth ? random(3) : 0;
			if (type == 0) return values[random(values.length)];
			if (type == 1) return Array.from({ length: random(4) }, () => create(depth - 1));
			return Object.fromEntries(
				Array.from({ length: random(5) }, () => [keys[random(keys.length)], create(depth - 1)])
			);
		};

		// Copy the object with some parts replaced, as when editing a form
		const edit = (value: unknown, depth: number): unknown => {
			if (random(8) == 0) return create(depth);
			if (Array.isArray(value)) return value.map((item) => edit(item, depth - 1));
			if (value?.constructor !== Object) return value;
			return Object.fromEntries(
				Object.entries(value).map(([key, item]) => [key, edit(item, depth - 1)])
			);
		};

		for (let i = 0; i < 2000; i++) {
			const obj1 = create(4);
			const obj2 = i % 2 ? edit(obj1, 4) : create(4);
			expect(comparePaths(obj1, obj2)).toStrictEqual(comparePathsReference(obj1, obj2));
		}
	});
});

test('Set paths', () => {
	const obj1 = {
		tags: {
			'3': true
		},
		deep: {
			test: true
		}
	};

	setPaths(obj1, [['name'], ['tags', '1']], () => true);

	expect(obj1).toStrictEqual({
		tags: { '1': true, '3': true },
		deep: { test: true },
		name: true
	});
});

test('Check path existence', () => {
	const errors = {
		tags: {
			'0': {
				id: true
			}
		}
	};

	expect(pathExists({}, ['tags', '0', 'id'])).toBeUndefined();

	expect(pathExists(errors, ['tags', '0', 'id'])).toMatchObject({
		parent: errors.tags[0],
		key: 'id',
		value: true,
		isLeaf: true,
		path: ['tags', '0', 'id']
	});
});

test('Check path existence with path longer than existing', () => {
	const data = {
		persons: ['Need at least 2 persons']
	};

	expect(pathExists(data, ['persons', '0', 'name'])).toBeUndefined();
});

test('Schema with array containing objects', async () => {
	const postSchema = z.object({
		questions: z
			.object({
				text: z.string(),
				generated: z.boolean()
			})
			.array()
			.min(1, {
				message: 'Must have at least one question'
			})
	});

	const form = await superValidate(zod(postSchema));
	expect(form.data).toStrictEqual({ questions: [] });
});
