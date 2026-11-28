import * as vscode from 'vscode';
import { CommandHost, createCommandHandlers, resolveIndent } from './commands';

function createVsCodeHost(): CommandHost {
	return {
		getActiveEditor() {
			const editor = vscode.window.activeTextEditor;
			if (!editor) {
				return undefined;
			}

			const selection = editor.selection;
			const hasSelection = !selection.isEmpty;
			const fullText = editor.document.getText();
			const selectedText = hasSelection ? editor.document.getText(selection) : fullText;

			return {
				hasSelection,
				selectedText,
				fullText,
				indent: resolveIndent(editor.options),
				replace(target, content) {
					const range = target === 'selection'
						? selection
						: new vscode.Range(
							editor.document.positionAt(0),
							editor.document.positionAt(fullText.length),
						);

					return editor.edit(editBuilder => {
						editBuilder.replace(range, content);
					});
				},
			};
		},
		showInfo(message) {
			vscode.window.showInformationMessage(message);
		},
		showError(message) {
			vscode.window.showErrorMessage(message);
		},
	};
}

export function activate(context: vscode.ExtensionContext) {
	const handlers = createCommandHandlers(createVsCodeHost());

	for (const [commandId, handler] of Object.entries(handlers)) {
		context.subscriptions.push(vscode.commands.registerCommand(commandId, handler));
	}
}

export function deactivate() {}
