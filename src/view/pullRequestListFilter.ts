/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from 'vscode';
import { PullRequestModel } from '../azdo/pullRequestModel';
import { convertBranchRefToBranchName } from '../azdo/utils';
import { matchesPullRequestFilter, parseFilterTerms } from '../common/pullRequestFilter';

const FILTER_KEY = 'azdopr.pullRequestListFilter';
const RECENT_KEY = 'azdopr.pullRequestListFilter.recent';
const MAX_RECENT = 10;
const FILTERED_CONTEXT = 'azdo:prListFiltered';

// One text filter shared by the Pull Requests and Dashboard tree views. The text is kept per
// workspace; recent filters are kept globally so they can be picked again from any window.
export class PullRequestListFilter implements vscode.Disposable {
	private readonly _onDidChange = new vscode.EventEmitter<string>();
	readonly onDidChange = this._onDidChange.event;
	private readonly _disposables: vscode.Disposable[] = [this._onDidChange];
	private _views: vscode.TreeView<unknown>[] = [];

	constructor(private readonly _workspaceState: vscode.Memento, private readonly _globalState: vscode.Memento) {}

	get text(): string {
		return this._workspaceState.get<string>(FILTER_KEY, '');
	}

	get terms(): string[] {
		return parseFilterTerms(this.text);
	}

	get recent(): string[] {
		return this._globalState.get<string[]>(RECENT_KEY, []);
	}

	matches(pr: PullRequestModel, repo?: string): boolean {
		return matchesPullRequestFilter(
			{
				number: pr.item.pullRequestId,
				title: pr.item.title,
				sourceBranch: convertBranchRefToBranchName(pr.item.sourceRefName ?? ''),
				targetBranch: convertBranchRefToBranchName(pr.item.targetRefName ?? ''),
				author: pr.item.createdBy?.displayName,
				repo,
			},
			this.terms,
		);
	}

	async set(text: string): Promise<void> {
		const trimmed = text.trim();
		await this._workspaceState.update(FILTER_KEY, trimmed);
		if (trimmed) {
			const recent = [trimmed, ...this.recent.filter(r => r.toLowerCase() !== trimmed.toLowerCase())];
			await this._globalState.update(RECENT_KEY, recent.slice(0, MAX_RECENT));
		}
		this.updateViews();
		this._onDidChange.fire(trimmed);
	}

	// Shows the active filter next to each view's title and flips the title-bar buttons.
	attachViews(views: vscode.TreeView<unknown>[]): void {
		this._views = views;
		this.updateViews();
	}

	private updateViews(): void {
		const text = this.text;
		for (const view of this._views) {
			view.description = text ? `Filter: ${text}` : undefined;
		}
		void vscode.commands.executeCommand('setContext', FILTERED_CONTEXT, !!text);
	}

	registerCommands(): void {
		const edit = () => this.promptForFilter();
		this._disposables.push(
			vscode.commands.registerCommand('azdopr.filterPullRequests', edit),
			vscode.commands.registerCommand('azdopr.editPullRequestFilter', edit),
			vscode.commands.registerCommand('azdopr.clearPullRequestFilter', () => this.set('')),
		);
	}

	private async promptForFilter(): Promise<void> {
		const current = this.text;
		const picked = await new Promise<string | undefined>(resolve => {
			const quickPick = vscode.window.createQuickPick<vscode.QuickPickItem>();
			quickPick.title = 'Filter Pull Requests';
			quickPick.placeholder = 'Words to match in title, number, branch, author or repo (empty clears the filter)';
			quickPick.value = current;
			// The typed text is always the first item, so Enter applies exactly what was typed instead of
			// a recent filter that merely contains it. With nothing typed, that first item clears.
			const showAll: vscode.QuickPickItem = { label: 'Show all pull requests', alwaysShow: true };
			const buildItems = (value: string): vscode.QuickPickItem[] => {
				const typed = value.trim();
				const items: vscode.QuickPickItem[] = [
					typed ? { label: typed, description: 'Apply filter', alwaysShow: true } : showAll,
				];
				const recent = this.recent.filter(r => r.toLowerCase() !== typed.toLowerCase());
				if (recent.length) {
					items.push(
						{ label: 'Recent', kind: vscode.QuickPickItemKind.Separator },
						...recent.map(r => ({ label: r })),
					);
				}
				return items;
			};
			quickPick.items = buildItems(current);
			quickPick.onDidChangeValue(value => (quickPick.items = buildItems(value)));
			let accepted = false;
			quickPick.onDidAccept(() => {
				accepted = true;
				const item = quickPick.selectedItems[0];
				resolve(!item || item === showAll ? '' : item.label);
				quickPick.hide();
			});
			quickPick.onDidHide(() => {
				if (!accepted) {
					resolve(undefined);
				}
				quickPick.dispose();
			});
			quickPick.show();
		});
		if (picked !== undefined && picked !== current) {
			await this.set(picked);
		}
	}

	dispose(): void {
		this._disposables.forEach(d => d.dispose());
	}
}

const active: { filter?: PullRequestListFilter } = {};

export function setPullRequestListFilter(filter: PullRequestListFilter | undefined): void {
	active.filter = filter;
}

// The active filter, or undefined before activation (tests construct tree nodes without one).
export function getPullRequestListFilter(): PullRequestListFilter | undefined {
	return active.filter;
}
