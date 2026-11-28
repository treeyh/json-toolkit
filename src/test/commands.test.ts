const assert: typeof import('assert') = require('assert');
const { suite, test } = require('mocha') as typeof import('mocha');
const commands: typeof import('../commands') = require('../commands');

interface MockEditorOptions {
	fullText: string;
	selectedText?: string;
	indent?: string | number;
	replaceResult?: boolean;
}

function createHarness(editorOptions?: MockEditorOptions) {
	const infoMessages: string[] = [];
	const errorMessages: string[] = [];
	const replacements: Array<{ target: 'selection' | 'document'; content: string }> = [];

	const host: import('../commands').CommandHost = {
		getActiveEditor() {
			if (!editorOptions) {
				return undefined;
			}

			const hasSelection = editorOptions.selectedText !== undefined;
			return {
				hasSelection,
				selectedText: hasSelection ? editorOptions.selectedText! : editorOptions.fullText,
				fullText: editorOptions.fullText,
				indent: editorOptions.indent ?? 4,
				async replace(target, content) {
					replacements.push({ target, content });
					return editorOptions.replaceResult ?? true;
				},
			};
		},
		showInfo(message) {
			infoMessages.push(message);
		},
		showError(message) {
			errorMessages.push(message);
		},
	};

	return {
		handlers: commands.createCommandHandlers(host),
		infoMessages,
		errorMessages,
		replacements,
	};
}

suite('commands', () => {
	suite('resolveIndent', () => {
		test('uses tab when insertSpaces is false', () => {
			assert.strictEqual(commands.resolveIndent({ insertSpaces: false, tabSize: 2 }), '\t');
		});

		test('uses numeric tabSize when insertSpaces is true', () => {
			assert.strictEqual(commands.resolveIndent({ insertSpaces: true, tabSize: 2 }), 2);
		});

		test('falls back to 4 spaces when options are unavailable or auto', () => {
			assert.strictEqual(commands.resolveIndent({ insertSpaces: 'auto', tabSize: 'auto' }), 4);
			assert.strictEqual(commands.resolveIndent({}), 4);
		});
	});

	suite('no active editor', () => {
		test('every command shows a single error and stops immediately', async () => {
			for (const commandId of Object.values(commands.COMMAND_IDS)) {
				const harness = createHarness(undefined);
				await harness.handlers[commandId]();

				assert.strictEqual(harness.infoMessages.length, 0, `${commandId} should not show info`);
				assert.strictEqual(harness.errorMessages.length, 1, `${commandId} should show exactly one error`);
				assert.strictEqual(harness.replacements.length, 0, `${commandId} should not attempt edit`);
			}
		});
	});

	suite('validateJson', () => {
		test('reports valid document json', async () => {
			const harness = createHarness({ fullText: '{"a":1}' });
			await harness.handlers[commands.COMMAND_IDS.validateJson]();

			assert.deepStrictEqual(harness.infoMessages, ['文档是一个有效的JSON格式']);
			assert.deepStrictEqual(harness.errorMessages, []);
		});

		test('reports valid selected json', async () => {
			const harness = createHarness({ fullText: 'prefix {"a":1} suffix', selectedText: '{"a":1}' });
			await harness.handlers[commands.COMMAND_IDS.validateJson]();

			assert.deepStrictEqual(harness.infoMessages, ['选中的文本是一个有效的JSON格式']);
			assert.deepStrictEqual(harness.errorMessages, []);
		});

		test('includes parser error details for invalid json', async () => {
			const harness = createHarness({ fullText: '{"a":}' });
			await harness.handlers[commands.COMMAND_IDS.validateJson]();

			assert.deepStrictEqual(harness.infoMessages, []);
			assert.strictEqual(harness.errorMessages.length, 1);
			assert.ok(harness.errorMessages[0].startsWith('文档内容不是一个有效的JSON格式：'));
			assert.ok(harness.errorMessages[0].length > '文档内容不是一个有效的JSON格式：'.length);
		});
	});

	suite('minifyJson', () => {
		test('falls back to full document when selection is invalid json', async () => {
			const harness = createHarness({
				fullText: '{\n  "a": 1,\n  "b": 2\n}',
				selectedText: '"a": 1',
			});
			await harness.handlers[commands.COMMAND_IDS.minifyJson]();

			assert.deepStrictEqual(harness.errorMessages, []);
			assert.deepStrictEqual(harness.replacements, [
				{ target: 'document', content: '{"a":1,"b":2}' },
			]);
		});

		test('minifies only the selection when selection is valid json', async () => {
			const harness = createHarness({
				fullText: 'note: {\n  "a": 1\n}',
				selectedText: '{\n  "a": 1\n}',
			});
			await harness.handlers[commands.COMMAND_IDS.minifyJson]();

			assert.deepStrictEqual(harness.errorMessages, []);
			assert.deepStrictEqual(harness.replacements, [
				{ target: 'selection', content: '{"a":1}' },
			]);
		});
	});

	suite('prettifyJson and sortJsonByKey indentation', () => {
		test('prettifyJson respects editor indent', async () => {
			const harness = createHarness({ fullText: '{"b":1,"a":2}', indent: 2 });
			await harness.handlers[commands.COMMAND_IDS.prettifyJson]();

			assert.deepStrictEqual(harness.replacements, [
				{ target: 'document', content: '{\n  "b": 1,\n  "a": 2\n}' },
			]);
		});

		test('sortJsonByKey respects tab indent', async () => {
			const harness = createHarness({ fullText: '{"b":1,"a":2}', indent: '\t' });
			await harness.handlers[commands.COMMAND_IDS.sortJsonByKey]();

			assert.deepStrictEqual(harness.replacements, [
				{ target: 'document', content: '{\n\t"a": 2,\n\t"b": 1\n}' },
			]);
		});
	});

	suite('unescapeJson', () => {
		test('shows specific error when input is a plain json object', async () => {
			const harness = createHarness({ fullText: '{"a":1}' });
			await harness.handlers[commands.COMMAND_IDS.unescapeJson]();

			assert.deepStrictEqual(harness.errorMessages, [
				'去转义失败：内容是有效的JSON，但它不是一个需要去转义的字符串。',
			]);
			assert.deepStrictEqual(harness.replacements, []);
		});

		test('shows specific error when selected text is plain json inside non-json document', async () => {
			const harness = createHarness({ fullText: 'markdown text {"a":1}', selectedText: '{"a":1}' });
			await harness.handlers[commands.COMMAND_IDS.unescapeJson]();

			assert.deepStrictEqual(harness.errorMessages, [
				'去转义失败：内容是有效的JSON，但它不是一个需要去转义的字符串。',
			]);
		});

		test('shows syntax error when input is not an escaped json string', async () => {
			const harness = createHarness({ fullText: 'not-json' });
			await harness.handlers[commands.COMMAND_IDS.unescapeJson]();

			assert.deepStrictEqual(harness.errorMessages, [
				'去转义失败：文本不是一个有效的、被转义的JSON字符串。',
			]);
		});
	});

	suite('escapeJson and unicode commands', () => {
		test('escapeJson escapes full document', async () => {
			const harness = createHarness({ fullText: '{"a": 1}' });
			await harness.handlers[commands.COMMAND_IDS.escapeJson]();

			assert.deepStrictEqual(harness.replacements, [
				{ target: 'document', content: '{\\"a\\":1}' },
			]);
		});

		test('jsonToUnicode converts non-ascii characters', async () => {
			const harness = createHarness({ fullText: '{"text":"中文"}' });
			await harness.handlers[commands.COMMAND_IDS.jsonToUnicode]();

			assert.deepStrictEqual(harness.replacements, [
				{ target: 'document', content: '{"text":"\\u4e2d\\u6587"}' },
			]);
		});

		test('unicodeToJson restores unicode characters', async () => {
			const harness = createHarness({ fullText: '{"text":"\\u4e2d\\u6587"}' });
			await harness.handlers[commands.COMMAND_IDS.unicodeToJson]();

			assert.deepStrictEqual(harness.replacements, [
				{ target: 'document', content: '{"text":"中文"}' },
			]);
		});
	});

	suite('edit failure handling', () => {
		test('shows error message when editor refuses edit', async () => {
			const harness = createHarness({ fullText: '{"a":1}', replaceResult: false });
			await harness.handlers[commands.COMMAND_IDS.prettifyJson]();

			assert.strictEqual(harness.replacements.length, 1);
			assert.deepStrictEqual(harness.errorMessages, ['写入编辑器失败，文档可能为只读状态。']);
		});
	});
});
