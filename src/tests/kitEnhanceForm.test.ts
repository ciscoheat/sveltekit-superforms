import { describe, expect, it } from 'vitest';
import { bindKitEnhance } from '#lib/client/kitEnhanceForm.js';

describe('bindKitEnhance', () => {
	it('uses the Kit 3.7 attachment call and removes the handler only on destroy', () => {
		const calls: string[] = [];
		let destroyed = false;
		const form = { id: 'invoice' } as unknown as HTMLFormElement;

		const kitEnhance = ((first: unknown, second?: unknown) => {
			if (typeof first === 'function') {
				calls.push('attachment');
				return (element: HTMLFormElement) => {
					calls.push('apply');
					expect(element).toBe(form);
					expect(second).toBeUndefined();
					return () => {
						destroyed = true;
					};
				};
			}
			calls.push('legacy');
			return { destroy() {} };
		}) as never;

		const submit = async () => {};
		const bound = bindKitEnhance(kitEnhance, form, submit);

		expect(calls).toEqual(['attachment', 'apply']);
		expect(destroyed).toBe(false);

		bound.destroy();
		expect(destroyed).toBe(true);
	});

	it('falls back to the two-argument call when the attachment call throws', () => {
		const calls: string[] = [];
		const form = { id: 'invoice' } as unknown as HTMLFormElement;
		let destroyed = false;

		const kitEnhance = ((first: unknown, second?: unknown) => {
			if (typeof first === 'function') {
				throw new TypeError('form element required');
			}
			calls.push('legacy');
			expect(first).toBe(form);
			expect(typeof second).toBe('function');
			return {
				destroy() {
					destroyed = true;
				}
			};
		}) as never;

		const bound = bindKitEnhance(kitEnhance, form, async () => {});
		expect(calls).toEqual(['legacy']);
		bound.destroy();
		expect(destroyed).toBe(true);
	});
});
