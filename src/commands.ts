import * as ops from './json-ops';

export const COMMAND_IDS = {
	validateJson: 'json-toolkit.validateJson',
	prettifyJson: 'json-toolkit.prettifyJson',
	minifyJson: 'json-toolkit.minifyJson',
	unescapeJson: 'json-toolkit.unescapeJson',
	escapeJson: 'json-toolkit.escapeJson',
	jsonToUnicode: 'json-toolkit.jsonToUnicode',
	unicodeToJson: 'json-toolkit.unicodeToJson',
	sortJsonByKey: 'json-toolkit.sortJsonByKey',
} as const;

export type CommandId = (typeof COMMAND_IDS)[keyof typeof COMMAND_IDS];

export interface EditorIndentOptions {
	insertSpaces?: boolean | string;
	tabSize?: number | string;
}

export interface EditorContext {
	hasSelection: boolean;
	selectedText: string;
	fullText: string;
	indent: string | number;
	replace(target: 'selection' | 'document', content: string): PromiseLike<boolean> | boolean;
}

export interface CommandHost {
	getActiveEditor(): EditorContext | undefined;
	showInfo(message: string): void;
	showError(message: string): void;
}

const NO_ACTIVE_EDITOR_MESSAGE = '当前没有活动的编辑器窗口。';
const EDIT_FAILED_MESSAGE = '写入编辑器失败，文档可能为只读状态。';

export function resolveIndent(options: EditorIndentOptions): string | number {
	if (options.insertSpaces === false) {
		return '\t';
	}

	if (typeof options.tabSize === 'number' && options.tabSize > 0) {
		return options.tabSize;
	}

	return 4;
}

function isUnescapedNotStringError(error: unknown): boolean {
	return error instanceof Error && error.message === ops.UNESCAPED_NOT_STRING_ERROR;
}

async function runTransform(
	host: CommandHost,
	transform: (content: string, indent: string | number) => string,
	resolveErrorMessage: (primaryError: unknown, fallbackError?: unknown) => string,
): Promise<void> {
	const editor = host.getActiveEditor();
	if (!editor) {
		host.showError(NO_ACTIVE_EDITOR_MESSAGE);
		return;
	}

	let target: 'selection' | 'document' = editor.hasSelection ? 'selection' : 'document';
	let transformed: string;

	try {
		transformed = transform(editor.selectedText, editor.indent);
	} catch (primaryError) {
		if (!editor.hasSelection) {
			host.showError(resolveErrorMessage(primaryError));
			return;
		}

		try {
			transformed = transform(editor.fullText, editor.indent);
			target = 'document';
		} catch (fallbackError) {
			host.showError(resolveErrorMessage(primaryError, fallbackError));
			return;
		}
	}

	const applied = await editor.replace(target, transformed);
	if (!applied) {
		host.showError(EDIT_FAILED_MESSAGE);
	}
}

export function createCommandHandlers(host: CommandHost): Record<CommandId, () => Promise<void>> {
	return {
		[COMMAND_IDS.validateJson]: async () => {
			const editor = host.getActiveEditor();
			if (!editor) {
				host.showError(NO_ACTIVE_EDITOR_MESSAGE);
				return;
			}

			const validation = ops.validateJson(editor.selectedText);
			if (validation.valid) {
				host.showInfo(editor.hasSelection ? '选中的文本是一个有效的JSON格式' : '文档是一个有效的JSON格式');
				return;
			}

			const prefix = editor.hasSelection
				? '选中的文本不是一个有效的JSON格式'
				: '文档内容不是一个有效的JSON格式';
			host.showError(`${prefix}：${validation.error}`);
		},

		[COMMAND_IDS.prettifyJson]: () => runTransform(
			host,
			(content, indent) => ops.prettify(content, indent),
			() => '格式化失败：内容不是一个有效的JSON格式。',
		),

		[COMMAND_IDS.minifyJson]: () => runTransform(
			host,
			content => ops.minify(content),
			() => '压缩失败：内容不是一个有效的JSON格式。',
		),

		[COMMAND_IDS.unescapeJson]: () => runTransform(
			host,
			content => ops.unescape(content),
			(primaryError, fallbackError) => {
				if (isUnescapedNotStringError(fallbackError) || isUnescapedNotStringError(primaryError)) {
					return '去转义失败：内容是有效的JSON，但它不是一个需要去转义的字符串。';
				}
				return '去转义失败：文本不是一个有效的、被转义的JSON字符串。';
			},
		),

		[COMMAND_IDS.escapeJson]: () => runTransform(
			host,
			content => ops.escape(content),
			() => '转义失败：内容不是一个有效的JSON格式。',
		),

		[COMMAND_IDS.jsonToUnicode]: () => runTransform(
			host,
			content => ops.jsonToUnicode(content),
			() => '转换为Unicode失败：内容不是一个有效的JSON格式。',
		),

		[COMMAND_IDS.unicodeToJson]: () => runTransform(
			host,
			content => ops.unicodeFromJson(content),
			() => '从Unicode转换失败：内容不是一个有效的JSON格式。',
		),

		[COMMAND_IDS.sortJsonByKey]: () => runTransform(
			host,
			(content, indent) => ops.sortByKey(content, indent),
			() => '排序失败：内容不是一个有效的JSON格式。',
		),
	};
}
