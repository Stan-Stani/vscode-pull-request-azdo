import { strict as assert } from 'assert';

import * as vscode from 'vscode';
import { FolderRepositoryManager } from '../../azdo/folderRepositoryManager';
import { PRType } from '../../azdo/interface';
import { PullRequestModel } from '../../azdo/pullRequestModel';
import { PullRequestListFilter, setPullRequestListFilter } from '../../view/pullRequestListFilter';
import { CategoryTreeNode, PRCategoryActionNode, PRCategoryActionType } from '../../view/treeNodes/categoryNode';
import { PRNode } from '../../view/treeNodes/pullRequestNode';
import { BaseTreeNode } from '../../view/treeNodes/treeNode';
import { InMemoryMemento } from '../mocks/inMemoryMemento';
import { MockTelemetry } from '../mocks/mockTelemetry';

function fakePullRequest(id: number, title: string): PullRequestModel {
	return ({
		item: { pullRequestId: id, title, sourceRefName: `refs/heads/us/${id}`, targetRefName: 'refs/heads/main' },
	} as unknown) as PullRequestModel;
}

describe('CategoryTreeNode filtering', function () {
	let filter: PullRequestListFilter;
	let category: CategoryTreeNode;

	beforeEach(function () {
		filter = new PullRequestListFilter(new InMemoryMemento(), new InMemoryMemento());
		setPullRequestListFilter(filter);
		const folderManager = ({
			repository: { rootUri: vscode.Uri.file('/repo') },
			getLocalPullRequests: async () => [fakePullRequest(1, 'Payment retry'), fakePullRequest(2, 'Invoice layout')],
		} as unknown) as FolderRepositoryManager;
		category = new CategoryTreeNode({} as BaseTreeNode, folderManager, new MockTelemetry(), PRType.LocalPullRequest);
	});

	afterEach(function () {
		setPullRequestListFilter(undefined);
		filter.dispose();
	});

	it('lists every pull request without a filter', async function () {
		const children = await category.getChildren();
		assert.deepEqual(
			children.map(c => (c as PRNode).pullRequestModel.item.pullRequestId),
			[1, 2],
		);
	});

	it('lists only matching pull requests', async function () {
		await filter.set('payment');
		const children = await category.getChildren();
		assert.equal(children.length, 1);
		assert.equal((children[0] as PRNode).pullRequestModel.item.pullRequestId, 1);
	});

	it('shows a clear-filter action when nothing matches', async function () {
		await filter.set('refund');
		const children = await category.getChildren();
		assert.equal(children.length, 1);
		const action = children[0] as PRCategoryActionNode;
		assert.equal(action.type, PRCategoryActionType.NoFilterMatches);
		assert.equal(action.label, 'No pull requests match "refund"');
		assert.equal(action.command?.command, 'azdopr.clearPullRequestFilter');
	});
});
