/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import path from 'path';
import * as vscode from 'vscode';
import { fetchDashboardCategory, getActivityDate } from './dashboardData';
import { FolderRepositoryManager } from '../azdo/folderRepositoryManager';
import { PRType } from '../azdo/interface';
import { PullRequestModel } from '../azdo/pullRequestModel';
import { RepositoriesManager } from '../azdo/repositoriesManager';
import { convertBranchRefToBranchName } from '../azdo/utils';
import Logger from '../common/logger';
import { formatError } from '../common/utils';

export interface SwitchCandidate {
	folderManager: FolderRepositoryManager;
	pr: PullRequestModel;
	isLocal: boolean;
	isCheckedOut: boolean;
}

export interface SwitchPickItem extends vscode.QuickPickItem {
	candidate: SwitchCandidate;
}

const OPEN_BUTTON: vscode.QuickInputButton = {
	iconPath: new vscode.ThemeIcon('preview'),
	tooltip: 'Open without checking out',
};

// Checked-out PR first, then PRs with a local branch (what you were recently working on), then the
// rest by recent activity. A PR that is both local and active keeps its higher-ranked entry.
export function orderSwitchCandidates(candidates: SwitchCandidate[]): SwitchCandidate[] {
	const rank = (c: SwitchCandidate) => {
		if (c.isCheckedOut) {
			return 0;
		}
		return c.isLocal ? 1 : 2;
	};
	const activity = (c: SwitchCandidate) => getActivityDate(c.pr)?.getTime() ?? 0;
	const sorted = candidates.toSorted((a, b) => rank(a) - rank(b) || activity(b) - activity(a));
	const seen = new Set<string>();
	return sorted.filter(c => {
		const key = `${c.folderManager.repository.rootUri.toString()}#${c.pr.item.pullRequestId}`;
		if (seen.has(key)) {
			return false;
		}
		seen.add(key);
		return true;
	});
}

export function toSwitchPickItem(candidate: SwitchCandidate): SwitchPickItem {
	const { pr, folderManager, isLocal, isCheckedOut } = candidate;
	const repo = path.basename(folderManager.repository.rootUri.fsPath);
	const source = convertBranchRefToBranchName(pr.item.sourceRefName ?? '');
	const target = convertBranchRefToBranchName(pr.item.targetRefName ?? '');
	let icon = '$(git-pull-request)';
	if (isCheckedOut) {
		icon = '$(check)';
	} else if (pr.item.isDraft) {
		icon = '$(git-pull-request-draft)';
	}
	const tags = [isCheckedOut ? 'checked out' : '', isLocal && !isCheckedOut ? 'local branch' : ''].filter(Boolean);
	return {
		label: `${icon} #${pr.item.pullRequestId}: ${pr.item.title ?? ''}`,
		description: `${source} → ${target}`,
		detail: [repo, pr.item.createdBy?.displayName, ...tags].filter(Boolean).join(' · '),
		buttons: [OPEN_BUTTON],
		candidate,
	};
}

function isCheckedOut(folderManager: FolderRepositoryManager, pr: PullRequestModel): boolean {
	return !!folderManager.activePullRequest?.equals(pr);
}

async function loadCandidates(reposManager: RepositoriesManager): Promise<SwitchCandidate[]> {
	const folderManagers = reposManager.folderManagers;

	const [active, local] = await Promise.all([
		fetchDashboardCategory(folderManagers, PRType.AllActive, false),
		Promise.all(
			folderManagers.map(async folderManager => {
				try {
					const prs = await folderManager.getLocalPullRequests();
					return prs.map(pr => ({ folderManager, pr }));
				} catch (e) {
					Logger.appendLine(`Switch to Pull Request: local pull requests failed: ${formatError(e)}`);
					return [];
				}
			}),
		),
	]);

	return [
		...local.flat().map(({ folderManager, pr }) => ({
			folderManager,
			pr,
			isLocal: true,
			isCheckedOut: isCheckedOut(folderManager, pr),
		})),
		...active.entries.map(({ folderManager, pr }) => ({
			folderManager,
			pr,
			isLocal: false,
			isCheckedOut: isCheckedOut(folderManager, pr),
		})),
	];
}

// Quick switcher: type to search open PRs across every repo in the workspace, Enter checks one out.
export function registerSwitchPullRequestCommand(reposManager: RepositoriesManager): vscode.Disposable {
	return vscode.commands.registerCommand('azdopr.switchToPullRequest', async () => {
		const quickPick = vscode.window.createQuickPick<SwitchPickItem>();
		quickPick.title = 'Switch to Pull Request';
		quickPick.placeholder = 'Search by title, number, branch, repo or author · Enter checks out';
		quickPick.matchOnDescription = true;
		quickPick.matchOnDetail = true;
		quickPick.busy = true;
		quickPick.show();

		const disposables: vscode.Disposable[] = [quickPick];
		const done = () => disposables.forEach(d => d.dispose());
		disposables.push(
			quickPick.onDidHide(done),
			quickPick.onDidAccept(() => {
				const picked = quickPick.selectedItems[0]?.candidate;
				quickPick.hide();
				if (!picked) {
					return;
				}
				// Already checked out: switching again is a no-op, so just bring its page up.
				const command = picked.isCheckedOut ? 'azdopr.openDescription' : 'azdopr.pick';
				void vscode.commands.executeCommand(command, picked.pr);
			}),
			quickPick.onDidTriggerItemButton(({ item }) => {
				quickPick.hide();
				void vscode.commands.executeCommand('azdopr.openDescription', item.candidate.pr);
			}),
		);

		try {
			const items = orderSwitchCandidates(await loadCandidates(reposManager)).map(c => toSwitchPickItem(c));
			quickPick.items = items;
			if (items.length === 0) {
				quickPick.placeholder = 'No open pull requests found in this workspace';
			}
		} catch (e) {
			quickPick.placeholder = `Loading pull requests failed: ${formatError(e)}`;
		} finally {
			quickPick.busy = false;
		}
	});
}
