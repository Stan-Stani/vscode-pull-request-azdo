import { strict as assert } from 'assert';

import { createSandbox, SinonSandbox } from 'sinon';
import { PullRequestModel } from '../../azdo/pullRequestModel';
import { PullRequestListFilter } from '../../view/pullRequestListFilter';
import { InMemoryMemento } from '../mocks/inMemoryMemento';

function fakePullRequest(id: number, title: string): PullRequestModel {
	return ({
		item: {
			pullRequestId: id,
			title,
			sourceRefName: `refs/heads/us/${id}`,
			targetRefName: 'refs/heads/main',
			createdBy: { displayName: 'Sam Sample' },
		},
	} as unknown) as PullRequestModel;
}

describe('PullRequestListFilter', function () {
	let sinon: SinonSandbox;
	let filter: PullRequestListFilter;

	beforeEach(function () {
		sinon = createSandbox();
		filter = new PullRequestListFilter(new InMemoryMemento(), new InMemoryMemento());
	});

	afterEach(function () {
		filter.dispose();
		sinon.restore();
	});

	it('matches every pull request until a filter is set', function () {
		assert.ok(filter.matches(fakePullRequest(1, 'Anything')));
	});

	it('filters by title, number and branch name', async function () {
		await filter.set('payment');
		assert.ok(filter.matches(fakePullRequest(1, 'Payment retry')));
		assert.ok(!filter.matches(fakePullRequest(2, 'Invoice layout')));

		await filter.set('us/2');
		assert.ok(filter.matches(fakePullRequest(2, 'Invoice layout')));
		assert.ok(filter.matches(fakePullRequest(2, 'Invoice layout'), 'CoreAPI'));
	});

	it('trims, fires onDidChange, and clears with empty text', async function () {
		const changes: string[] = [];
		filter.onDidChange(text => {
			changes.push(text);
		});

		await filter.set('  payment ');
		await filter.set('');

		assert.deepEqual(changes, ['payment', '']);
		assert.equal(filter.text, '');
	});

	it('keeps recent filters newest first, without duplicates or empty entries', async function () {
		await filter.set('payment');
		await filter.set('invoice');
		await filter.set('Payment');
		await filter.set('');

		assert.deepEqual(filter.recent, ['Payment', 'invoice']);
	});
});
