import { strict as assert } from 'assert';

import { matchesPullRequestFilter, parseFilterTerms, PullRequestFilterFields } from '../../common/pullRequestFilter';

const pr: PullRequestFilterFields = {
	number: 4321,
	title: 'Fix Payment retry on declined cards',
	sourceBranch: 'us/19001-payment-retry',
	targetBranch: 'main',
	author: 'Sam Sample',
	repo: 'CoreAPI',
};

function matches(text: string, fields: PullRequestFilterFields = pr): boolean {
	return matchesPullRequestFilter(fields, parseFilterTerms(text));
}

describe('pullRequestFilter', function () {
	it('splits on whitespace, lowercases and drops a leading #', function () {
		assert.deepEqual(parseFilterTerms('  Payment   #123 '), ['payment', '123']);
		assert.deepEqual(parseFilterTerms(undefined), []);
		assert.deepEqual(parseFilterTerms('#'), []);
	});

	it('matches everything when the filter is empty', function () {
		assert.ok(matches(''));
		assert.ok(matches(' \t '));
	});

	it('matches title words case-insensitively', function () {
		assert.ok(matches('payment'));
		assert.ok(matches('PAYMENT'));
		assert.ok(!matches('invoice'));
	});

	it('matches number, branches, author and repo', function () {
		assert.ok(matches('#4321'));
		assert.ok(matches('19001'));
		assert.ok(matches('main'));
		assert.ok(matches('sam'));
		assert.ok(matches('coreapi'));
	});

	it('requires every word to match somewhere', function () {
		assert.ok(matches('payment sam'));
		assert.ok(!matches('payment invoice'));
	});

	it('tolerates missing fields', function () {
		assert.ok(matches('payment', { title: 'payment' }));
		assert.ok(!matches('payment', {}));
	});
});
