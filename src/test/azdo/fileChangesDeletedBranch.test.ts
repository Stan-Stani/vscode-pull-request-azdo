import { strict as assert } from 'assert';

import { GitBaseVersionDescriptor, GitPullRequest } from 'azure-devops-node-api/interfaces/GitInterfaces';
import { createSandbox, SinonSandbox } from 'sinon';
import { createMock } from 'ts-auto-mock';
import { GitApiImpl } from '../../api/api1';
import { CredentialStore } from '../../azdo/credentials';
import { IGitHubRef, IRepository, PullRequest } from '../../azdo/interface';
import { PullRequestModel } from '../../azdo/pullRequestModel';
import { Protocol } from '../../common/protocol';
import { Remote } from '../../common/remote';
import { MockGitProvider } from '../../gitProviders/mockGitProvider';
import { MockAzdoRepository } from '../mocks/mockAzdoRepository';
import { MockCommandRegistry } from '../mocks/mockCommandRegistry';
import { createFakeSecretStorage } from '../mocks/mockExtensionContext';
import { MockRepository } from '../mocks/mockRepository';
import { MockTelemetry } from '../mocks/mockTelemetry';

const LIVE_SOURCE = 'a'.repeat(40);
const LIVE_TARGET = 'b'.repeat(40);
const LAST_MERGE_SOURCE = 'c'.repeat(40);
const LAST_MERGE_TARGET = 'd'.repeat(40);

function ref(name: string, sha: string, exists: boolean): IGitHubRef {
	return { ref: name, sha, exists, repo: createMock<IRepository>({ cloneUrl: 'https://dev.azure.com/aaa/bbb/_git/bbb' }) };
}

describe('PullRequestModel.getFileChangesInfo with deleted branches', function () {
	let sinon: SinonSandbox;
	let azdoRepository: MockAzdoRepository;
	let remote: Remote;
	let telemetry: MockTelemetry;

	beforeEach(function () {
		sinon = createSandbox();
		MockCommandRegistry.install(sinon);
		telemetry = new MockTelemetry();
		const gitImpl = new GitApiImpl();
		gitImpl.registerGitProvider(new MockGitProvider(new MockRepository()));
		const credentialStore = new CredentialStore(telemetry, createFakeSecretStorage(), gitImpl);
		const url = 'https://dev.azure.com/aaa/bbb/_git/bbb';
		remote = new Remote('origin', url, new Protocol(url));
		azdoRepository = new MockAzdoRepository(remote, credentialStore, telemetry, sinon);
	});

	afterEach(function () {
		sinon.restore();
	});

	// Returns the base/target versions getFileChangesInfo asked the diff API for.
	async function requestedVersions(head: IGitHubRef, base: IGitHubRef) {
		const item: PullRequest = {
			...createMock<GitPullRequest>({
				pullRequestId: 7,
				sourceRefName: 'refs/heads/feature',
				targetRefName: 'refs/heads/parent-feature',
				lastMergeSourceCommit: { commitId: LAST_MERGE_SOURCE },
				lastMergeTargetCommit: { commitId: LAST_MERGE_TARGET },
			}),
			head,
			base,
			merged: false,
		};
		const pr = new PullRequestModel(telemetry, azdoRepository, remote, item);
		sinon.stub((pr as unknown) as { getMergeBase(): Promise<unknown[]> }, 'getMergeBase').resolves([]);
		const getCommitDiffs = sinon.stub(pr, 'getCommitDiffs').resolves(undefined);

		await pr.getFileChangesInfo();

		const [baseDescriptor, targetDescriptor] = getCommitDiffs.firstCall.args as [
			GitBaseVersionDescriptor,
			GitBaseVersionDescriptor,
		];
		return { base: baseDescriptor.version, target: targetDescriptor.version };
	}

	it('diffs live branch tips when both branches exist', async function () {
		const versions = await requestedVersions(ref('feature', LIVE_SOURCE, true), ref('parent-feature', LIVE_TARGET, true));
		assert.deepEqual(versions, { base: LIVE_TARGET, target: LIVE_SOURCE });
	});

	it('falls back to the last merge target commit when only the target branch was deleted', async function () {
		const versions = await requestedVersions(ref('feature', LIVE_SOURCE, true), ref('parent-feature', '', false));
		assert.deepEqual(versions, { base: LAST_MERGE_TARGET, target: LIVE_SOURCE });
	});

	it('uses both last merge commits when the source branch was deleted', async function () {
		const versions = await requestedVersions(ref('feature', '', false), ref('parent-feature', LIVE_TARGET, true));
		assert.deepEqual(versions, { base: LAST_MERGE_TARGET, target: LAST_MERGE_SOURCE });
	});
});
