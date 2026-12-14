import test from 'node:test';
import { classifyListingAvailability, detectHousingEvidence } from './jobSources.ts';
import assert from 'node:assert/strict';
import {
  classifyVisaEvidence,
  classifyAuthenticity,
  classifyRoleFit,
  evaluateHardEligibility,
  isFreshlyVerifiedLiveListing,
} from './jobEligibility.ts';

const profile = {
  citizenship: 'Pakistani',
  residence: 'Jeddah, Saudi Arabia',
} as const;

test('relocation, accommodation and flight benefits are extracted separately', () => {
  const evidence = detectHousingEvidence('Accommodation allowance, relocation assistance and return flight tickets are provided.');
  assert.match(evidence, /Accommodation/);
  assert.match(evidence, /relocation support/i);
  assert.match(evidence, /Flight \\/ airfare/);
  assert.match(detectHousingEvidence('Competitive salary and health insurance.'), /No accommodation/);
});

test('a live link check expires after 24 hours', () => {
  const now = Date.parse('2026-12-14T12:00:00.000Z');
  assert.equal(isFreshlyVerifiedLiveListing({ liveness_status: 'live', liveness_checked_at: '2026-12-14T11:00:00.000Z' } as any, now), true);
  assert.equal(isFreshlyVerifiedLiveListing({ liveness_status: 'live', liveness_checked_at: '2026-12-13T11:00:00.000Z' } as any, now), false);
  assert.equal(isFreshlyVerifiedLiveListing({ liveness_status: 'live', liveness_checked_at: null } as any, now), false);
});

test('vacancy liveness requires a reachable, non-closed listing page', () => {
  assert.equal(classifyListingAvailability(200, '<html>Apply now</html>'), 'live');
  assert.equal(classifyListingAvailability(404, ''), 'expired');
  assert.equal(classifyListingAvailability(410, ''), 'expired');
  assert.equal(classifyListingAvailability(200, '<p>This job is no longer available</p>'), 'expired');
  assert.equal(classifyListingAvailability(403, ''), 'unverified');
});

test('generic visa mention is not sponsorship evidence', () => {
  assert.equal(classifyVisaEvidence('Applicants must have valid work authorization.'), 'unknown');
  assert.equal(classifyVisaEvidence('Relocation assistance may be available.'), 'unknown');
});

test('explicit vacancy sponsorship is confirmed', () => {
  assert.equal(classifyVisaEvidence('We can sponsor the successful candidate.'), 'confirmed');
  assert.equal(classifyVisaEvidence('Visa sponsorship is available.'), 'confirmed');
});

test('explicit no-sponsorship language wins over generic mention', () => {
  assert.equal(classifyVisaEvidence('Visa sponsorship is not available.'), 'not_supported');
  assert.equal(classifyVisaEvidence('We do not offer visa sponsorship; applicants must already have the right to work.'), 'not_supported');
  assert.equal(classifyVisaEvidence('We do not provide sponsorship.'), 'not_supported');
  assert.equal(classifyVisaEvidence('We are unable to sponsor applicants.'), 'not_supported');
  assert.equal(classifyVisaEvidence('We do not provide housing, but visa sponsorship is available.'), 'confirmed');
  assert.equal(classifyVisaEvidence('We sponsor visas for eligible candidates.'), 'confirmed');
});

test('unverified and suspicious employers cannot pass authenticity gate', () => {
  assert.equal(classifyAuthenticity({ url: 'https://example.com/jobs/1', authenticity_status: 'unverified' } as any), 'unknown');
  assert.equal(classifyAuthenticity({ url: 'https://example.com/jobs/1', authenticity_status: 'suspicious' } as any), 'not_supported');
  assert.equal(classifyAuthenticity({ url: 'http://example.com/jobs/1', authenticity_status: 'likely_official' } as any), 'not_supported');
});

test('electronics technician and circuit-design roles are excluded', () => {
  assert.equal(classifyRoleFit({ title: 'Electronics Technician' } as any), 'not_supported');
  assert.equal(classifyRoleFit({ title: 'Hardware Engineer' } as any), 'not_supported');
  assert.equal(classifyRoleFit({ title: 'Hardware Engineer', description: 'PCB layout and schematic capture' } as any), 'not_supported');
});

test('robotics software role is not excluded merely for robotics', () => {
  assert.equal(classifyRoleFit({ title: 'Junior Robotics Software Engineer', description: 'Python, ROS, computer vision' } as any), 'confirmed');
});

test('remote role must explicitly include Saudi Arabia or worldwide', () => {
  const result = evaluateHardEligibility(profile as any, {
    title: 'Junior Software Engineer',
    location: 'Remote - US only',
    description: 'Remote role, no visa sponsorship.',
    visa_evidence: 'Not explicitly verified',
    url: 'https://jobs.ashbyhq.com/example/123',
    source: 'Ashby',
    authenticity_status: 'likely_official',
    authenticity_evidence: 'Official employer ATS board',
  } as any);
  assert.equal(result.status, 'block');
  assert.ok(result.reasons.some((reason) => reason.includes('Saudi Arabia')));
});

test('remote job with Saudi eligibility is not blocked by irrelevant visa wording', () => {
  const result = evaluateHardEligibility(profile as any, {
    title: 'Remote Junior Developer', location: 'Remote - Saudi Arabia',
    description: 'Remote position open to candidates in Saudi Arabia. No visa sponsorship is provided.',
    url: 'https://jobs.ashbyhq.com/example/123', source: 'Ashby', authenticity_status: 'likely_official',
  } as any);
  assert.equal(result.status, 'pass');
});

test('remote jobs explicitly excluding Saudi Arabia do not pass', () => {
  const result = evaluateHardEligibility(profile as any, {
    title: 'Remote Developer', location: 'Worldwide', description: 'Worldwide remote, except Saudi Arabia.',
    url: 'https://jobs.ashbyhq.com/example/123', source: 'Ashby', authenticity_status: 'likely_official',
  } as any);
  assert.equal(result.status, 'block');
});

test('remote country eligibility in description is recognized', () => {
  const result = evaluateHardEligibility(profile as any, {
    title: 'Junior Developer', location: 'Remote', description: 'Remote role open to Saudi Arabia residents. We can sponsor the successful candidate.',
    url: 'https://jobs.ashbyhq.com/example/123', source: 'Ashby', authenticity_status: 'likely_official',
  } as any);
  assert.equal(result.status, 'pass');
});

test('international on-site role without confirmed sponsorship is review, not pass', () => {
  const result = evaluateHardEligibility(profile as any, {
    title: 'Graduate Software Engineer',
    location: 'London, UK',
    description: 'Visa requirements apply.',
    visa_evidence: 'Work authorization mentioned',
    url: 'https://jobs.ashbyhq.com/example/123',
    source: 'Ashby',
    authenticity_status: 'likely_official',
    authenticity_evidence: 'Official employer ATS board',
  } as any);
  assert.equal(result.status, 'review');
  assert.notEqual(result.visa, 'confirmed');
});

test('Saudi on-site roles require explicit transferable Iqama evidence', () => {
  const base = {
    title: 'Junior Software Engineer',
    location: 'Jeddah, Saudi Arabia',
    url: 'https://jobs.ashbyhq.com/example/123',
    source: 'Ashby',
    authenticity_status: 'likely_official',
    authenticity_evidence: 'Official employer ATS board',
    visa_evidence: 'Not explicitly verified',
  };
  assert.equal(evaluateHardEligibility(profile as any, base as any).status, 'review');
  assert.equal(evaluateHardEligibility(profile as any, {
    ...base,
    description: 'Transferable Iqama accepted for this vacancy.',
  } as any).status, 'pass');
});
