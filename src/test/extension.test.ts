import * as assert from 'assert';
import * as vscode from 'vscode';
import { COMMAND_IDS } from '../commands';

suite('Extension Test Suite', () => {
	test('registers all json-toolkit commands after activation', async () => {
		const extension = vscode.extensions.getExtension('Treeyh.json-toolkit');
		assert.ok(extension, 'Extension Treeyh.json-toolkit should be loaded');

		await extension.activate();
		const registeredCommands = await vscode.commands.getCommands(true);

		for (const commandId of Object.values(COMMAND_IDS)) {
			assert.ok(
				registeredCommands.includes(commandId),
				`Expected command ${commandId} to be registered`,
			);
		}
	});
});
