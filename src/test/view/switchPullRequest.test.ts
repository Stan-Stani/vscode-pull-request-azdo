import { strict as assert } from 'assert';

import * as vscode from 'vscode';
import { FolderRepositoryManager } from '../../azdo/folderRepositoryManager';
import { PullRequestModel } from '../../azdo/pullRequestModel';
import { orderSwitchCandidates, SwitchCandidate, toSwitchPickItem } from '../../view/switchPullRequest';

const folderManager = ({ repository: { rootUri: vscode.Uri.file('/work/CoreAPI') } } as unknown) as FolderRepositoryManager;

function candidate(id: number, daysAgo: number, flags: Partial<SwitchCandidate> = {}): SwitchCandidate {
	const pr = ({
		item: {
			pullRequestId: id,
			title: `PR ${id}`,
			sourceRefName: `refs/heads/us/${id}-payment`,
			targetRefName: 'refs/heads/main',
			createdBy: { displayName: 'Sam Sample' },
			creationDate: new Date(Date.now() - daysAgo * 86_400_000),
		},
	} as unknown) as PullRequestModel;
	return { folderManager, pr, isLocal: false, isCheckedOut: false, ...flags };
}

describe('Switch to Pull Request', function () {
	it('orders checked out, then local branches, then the rest by recent activity', function () {
		const ordered = orderSwitchCandidates([
			candidate(1, 5),
			candidate(2, 1),
			candidate(3, 9, { isLocal: true }),
			candidate(4, 3, { isLocal: true, isCheckedOut: true }),
		]);
		assert.deepEqual(
			ordered.map(c => c.pr.item.pullRequestId),
			[4, 3, 2, 1],
		);
	});

	it('lists a PR that is both local and active once, as local', function () {
		const ordered = orderSwitchCandidates([candidate(7, 1), candidate(7, 1, { isLocal: true })]);
		assert.equal(ordered.length, 1);
		assert.ok(ordered[0].isLocal);
	});

	it('puts number and title in the label, branches in the description, repo and author in the detail', function () {
		const item = toSwitchPickItem(candidate(12, 0, { isLocal: true }));
		assert.equal(item.label, '$(git-pull-request) #12: PR 12');
		assert.equal(item.description, 'us/12-payment → main');
		assert.equal(item.detail, 'CoreAPI · Sam Sample · local branch');
	});

	it('marks the checked-out PR', function () {
		const item = toSwitchPickItem(candidate(5, 0, { isLocal: true, isCheckedOut: true }));
		assert.ok(item.label.startsWith('$(check) '));
		assert.ok(item.detail?.endsWith('checked out'));
	});
});
