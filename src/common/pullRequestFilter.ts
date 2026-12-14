/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// Text search over pull request lists. Shared by the tree views and the dashboard webview, so it
// must stay free of `vscode` imports.

export interface PullRequestFilterFields {
	number?: number;
	title?: string;
	sourceBranch?: string;
	targetBranch?: string;
	author?: string;
	repo?: string;
}

export function parseFilterTerms(text: string | undefined): string[] {
	return (text ?? '')
		.toLowerCase()
		.split(/\s+/)
		.map(term => term.replace(/^#/, ''))
		.filter(term => term.length > 0);
}

// True when every term appears (case-insensitively) in at least one field. No terms matches all.
export function matchesPullRequestFilter(fields: PullRequestFilterFields, terms: readonly string[]): boolean {
	if (terms.length === 0) {
		return true;
	}
	const haystack = [
		fields.number === undefined ? '' : String(fields.number),
		fields.title,
		fields.sourceBranch,
		fields.targetBranch,
		fields.author,
		fields.repo,
	]
		.filter(Boolean)
		.join('\n')
		.toLowerCase();
	return terms.every(term => haystack.includes(term));
}
