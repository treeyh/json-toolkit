export const UNESCAPED_NOT_STRING_ERROR = 'Unescaped value is not a string';

export type JsonValidationResult =
	| { valid: true }
	| { valid: false; error: string };

function parseJson(input: string): unknown {
	return JSON.parse(input);
}

function stringifyPretty(value: unknown, indent: string | number = 4): string {
	return JSON.stringify(value, null, indent);
}

function stringifyCompact(value: unknown): string {
	return JSON.stringify(value);
}

function toUnicodeEscape(char: string): string {
	return `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`;
}

function compareKeys(left: string, right: string): number {
	if (left < right) {
		return -1;
	}
	if (left > right) {
		return 1;
	}
	return 0;
}

function sortObjectKeysRecursively(value: unknown): unknown {
	if (Array.isArray(value)) {
		return value.map(sortObjectKeysRecursively);
	}

	if (value === null || typeof value !== 'object') {
		return value;
	}

	const entries = Object.entries(value as Record<string, unknown>).sort(([left], [right]) => compareKeys(left, right));
	const sorted: Record<string, unknown> = {};

	for (const [key, child] of entries) {
		sorted[key] = sortObjectKeysRecursively(child);
	}

	return sorted;
}

export function prettify(input: string, indent: string | number = 4): string {
	return stringifyPretty(parseJson(input), indent);
}

export function minify(input: string): string {
	return stringifyCompact(parseJson(input));
}

export function escape(input: string): string {
	return stripOuterQuotes(JSON.stringify(minify(input)));
}

export function unescape(input: string): string {
	try {
		const directValue = JSON.parse(input);
		if (typeof directValue !== 'string') {
			throw new Error(UNESCAPED_NOT_STRING_ERROR);
		}
		return directValue;
	} catch (error) {
		if (error instanceof Error && error.message === UNESCAPED_NOT_STRING_ERROR) {
			throw error;
		}

		const trimmed = input.trim();
		const wrapped = wrapIfBareObject(trimmed);
		if (wrapped === trimmed) {
			throw error;
		}

		const value = JSON.parse(wrapped);
		if (typeof value !== 'string' || value === trimmed) {
			throw error;
		}

		return value;
	}
}

export function jsonToUnicode(input: string): string {
	return minify(input).replace(/[^\x00-\x7F]/g, toUnicodeEscape);
}

export function unicodeFromJson(input: string): string {
	return minify(input);
}

export function sortByKey(input: string, indent: string | number = 4): string {
	return stringifyPretty(sortObjectKeysRecursively(parseJson(input)), indent);
}

export function validateJson(input: string): JsonValidationResult {
	try {
		parseJson(input);
		return { valid: true };
	} catch (error) {
		return {
			valid: false,
			error: error instanceof Error ? error.message : String(error),
		};
	}
}

export function isValidJson(input: string): boolean {
	return validateJson(input).valid;
}

export function wrapIfBareObject(input: string): string {
	const trimmed = input.trim();
	const isBareObject = trimmed.startsWith('{') && trimmed.endsWith('}');
	const isBareArray = trimmed.startsWith('[') && trimmed.endsWith(']');
	const isBareEscapedString = trimmed.length >= 4 && trimmed.startsWith('\\"') && trimmed.endsWith('\\"');

	return isBareObject || isBareArray || isBareEscapedString ? `"${trimmed}"` : input;
}

export function stripOuterQuotes(input: string): string {
	if (input.length > 2 && input.startsWith('"') && input.endsWith('"')) {
		return input.slice(1, -1);
	}

	return input;
}
