import { bench, describe } from 'vitest';
import { comparePaths } from '#lib/traversal.js';
import { clone } from '#lib/utils.js';
import { comparePathsReference } from './comparePaths.reference.js';

// Run with: pnpm vitest bench --run

/** A form with a list of rows, five values in each. */
function createForm(values: number) {
	return {
		rows: Array.from({ length: values / 5 }, (_, i) => ({
			id: i,
			name: `Name ${i}`,
			active: i % 2 == 0,
			created: new Date(i),
			address: { city: `City ${i}` }
		}))
	};
}

for (const values of [10, 100, 10000]) {
	const clean = createForm(values);

	const oneChange = clone(clean);
	oneChange.rows[oneChange.rows.length - 1].name = 'Changed';

	const manyChanges = clone(clean);
	for (const row of manyChanges.rows) row.name += ' changed';

	for (const [changes, form] of [
		['one change', oneChange],
		['every row changed', manyChanges]
	] as const) {
		describe(`${values} values, ${changes}`, () => {
			bench('before', () => void comparePathsReference(form, clean));
			bench('after', () => void comparePaths(form, clean));
		});
	}
}
