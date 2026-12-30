/**
 * SvelteKit 3.7 deprecates `enhance(form, submit)` and prefers `enhance(submit)(form)`.
 * Older Kit releases only accept the form element first, and calling them with the
 * submit function throws. Use the attachment call when it returns a function.
 */
export function bindKitEnhance<S>(
	kitEnhance: (form: HTMLFormElement, submit: S) => { destroy(): void },
	form: HTMLFormElement,
	submit: S
): { destroy(): void } {
	try {
		const attached = (kitEnhance as unknown as (submit: S) => unknown)(submit);
		if (typeof attached === 'function') {
			const destroy = (attached as (form: HTMLFormElement) => unknown)(form);
			return {
				destroy() {
					if (typeof destroy === 'function') destroy();
				}
			};
		}
	} catch {
		// SvelteKit 2 and Kit 3.0 throw when the first argument is not a form.
	}

	return kitEnhance(form, submit);
}
