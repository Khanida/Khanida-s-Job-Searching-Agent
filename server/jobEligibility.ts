import type { CandidateProfile, JobItem } from '../src/types.ts';

export type EvidenceState = 'confirmed' | 'not_supported' | 'unknown';
export type GateStatus = 'pass' | 'block' | 'review';

export interface HardEligibilityResult {
  status: GateStatus;
  visa: EvidenceState;
  authenticity: EvidenceState;
  role: EvidenceState;
  reasons: string[];
}

/** Only explicit, vacancy-specific sponsorship language counts. */
export function classifyVisaEvidence(text: string): EvidenceState {
  const value = (text || '').replace(/\s+/g, ' ').trim();
  if (!value) return 'unknown';

  const negative = /\b(no\s+(?:visa\s+)?sponsorship|not\s+(?:offering|providing)\s+(?:(?:visa|work permit)\s+)?sponsorship|(?:visa\s+)?sponsorship\s+(?:is\s+)?(?:not available|not provided|not offered|unavailable|excluded)|(?:do not|don't|cannot|can't|will not|won't|unable to|not able to)\s+(?:provide|offer|consider)\s+(?:(?:visa|work permit)\s+)?sponsorship|(?:do not|don't|cannot|can't|will not|won't|unable to|not able to)\s+sponsor(?:\s+(?:visas?|work permits?|candidates?|applicants?))?)\b/i;
  if (negative.test(value)) return 'not_supported';

  const positive = /\b(we (?:can|will|do) sponsor|we sponsor (?:visas?|work permits?)|visa sponsorship (?:is )?(?:available|provided|offered)|sponsorship (?:is )?(?:available|provided|offered|considered)|(?:will|can) sponsor (?:the )?(?:successful )?candidate|employer-sponsored visa|work permit sponsorship (?:available|provided|offered)|sponsor(?:ship)? available for (?:international|overseas) applicants)\b/i;
  return positive.test(value) ? 'confirmed' : 'unknown';
}

export function classifyAuthenticity(job: Partial<JobItem>): EvidenceState {
  const url = String(job.url || '');
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return 'not_supported';
  }
  if (parsed.protocol !== 'https:') return 'not_supported';
  if (job.authenticity_status === 'suspicious') return 'not_supported';
  if (job.authenticity_status !== 'likely_official') return 'unknown';

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const knownAts = ['boards.greenhouse.io', 'job-boards.greenhouse.io', 'jobs.ashbyhq.com', 'jobs.lever.co'];
  const officialSource = /google careers/i.test(String(job.source || ''));
  const googleHost = host === 'google.com' || host.endsWith('.google.com');
  const trustedAts = knownAts.some((domain) => host === domain || host.endsWith('.' + domain));
  return (officialSource && googleHost) || trustedAts ? 'confirmed' : 'unknown';
}

export function classifyRoleFit(job: Partial<JobItem>): EvidenceState {
  const title = String(job.title || '').toLowerCase();
  const description = String(job.description || '').toLowerCase();
  const hardwareHeavyTitle = /\b(electronics? technician|electrical technician|electronics? engineer|electrical engineer|hardware engineer|hardware technician|hardware validation engineer|hardware test engineer|product hardware engineer|pcb designer|pcb design engineer|circuit design engineer|hardware test technician|assembly technician|electrical installer|electrical design engineer)\b/i.test(title);
  if (hardwareHeavyTitle) return 'not_supported';

  const explicitElectronicsDuties = /\b(pcb layout|schematic capture|circuit design|soldering|electrical installation|circuit board assembly|component-level repair|electronic assembly)\b/i.test(description);
  const softwareOrientedTitle = /\b(software|application|backend|back-end|frontend|front-end|qa|quality assurance|test automation|data|ai|machine learning|robotics software|firmware|cloud|it support|technical support|systems analyst|graduate|junior developer)\b/i.test(title);
  if (explicitElectronicsDuties && !softwareOrientedTitle) return 'not_supported';
  return 'confirmed';
}

function isRemoteRole(job: Partial<JobItem>): boolean {
  return /\b(remote|worldwide|work from anywhere|anywhere in the world)\b/i.test(
    `${job.location || ''} ${job.title || ''} ${job.description || ''}`
  );
}

function remoteIncludesCurrentResidence(profile: Partial<CandidateProfile>, job: Partial<JobItem>): boolean {
  const haystack = String(job.location || '') + ' ' + String(job.title || '') + ' ' + String(job.description || '');
  const country = (profile.residence || '').split(',').pop()?.trim() || '';
  if (!country) return false;
  const escapedCountry = country.replace(/[.*+?^\${}()|[\]\\]/g, '\\$&');
  const excludedBeforeCountry = new RegExp(
    '\\b(?:except|excluding|exclude|not open to|not available to|not eligible in|cannot hire in|not hiring in|unable to hire in)\\b.{0,60}\\b' + escapedCountry + '\\b',
    'i'
  );
  const excludedAfterCountry = new RegExp(
    '\\b' + escapedCountry + '\\b.{0,60}\\b(?:not eligible|not available|excluded|ineligible)\\b',
    'i'
  );
  if (excludedBeforeCountry.test(haystack) || excludedAfterCountry.test(haystack)) return false;
  if (/\b(worldwide|anywhere in the world|global remote)\b/i.test(haystack)) return true;
  return new RegExp('\\b' + escapedCountry + '\\b', 'i').test(haystack);
}

/** Unknown evidence never passes the mandatory Daily Picks gate. */
export function evaluateHardEligibility(
  profile: Partial<CandidateProfile>,
  job: Partial<JobItem>
): HardEligibilityResult {
  const reasons: string[] = [];
  const visa = classifyVisaEvidence(`${job.visa_evidence || ''} ${job.description || ''}`);
  const authenticity = classifyAuthenticity(job);
  const role = classifyRoleFit(job);
  const remote = isRemoteRole(job);
  const localSaudiRole = !remote && /\b(saudi arabia|saudi|jeddah|riyadh)\b/i.test(String(job.location || ''));
  const needsVisa = !remote && !localSaudiRole;
  const remoteEligible = !remote || remoteIncludesCurrentResidence(profile, job);

  if (authenticity === 'not_supported') reasons.push('Reject: the application URL is invalid, insecure, or marked suspicious.');
  else if (authenticity === 'unknown') reasons.push('Investigate: the employer and vacancy source are not verified as official.');
  if (role === 'not_supported') reasons.push('Reject: this is an electronics/electrical-heavy role outside the candidate’s stated experience.');

  if (remote && !remoteEligible) reasons.push('Reject: remote eligibility for Saudi Arabia is not stated.');
  if (needsVisa && visa === 'not_supported') reasons.push('Reject: the vacancy explicitly does not offer visa sponsorship.');
  if (needsVisa && visa === 'unknown') reasons.push('Investigate: vacancy-specific visa sponsorship for an overseas applicant is not confirmed.');
  if (localSaudiRole) reasons.push('Investigate: Saudi work authorization / Iqama transfer eligibility needs confirmation.');

  if (authenticity === 'not_supported' || role === 'not_supported' || (remote && !remoteEligible) || (needsVisa && visa === 'not_supported')) {
    return { status: 'block', visa, authenticity, role, reasons };
  }

  const localIqamaTransferConfirmed = /\b(transferable iqama|iqama transfer (?:available|accepted)|sponsorship transfer (?:available|accepted)|transfer of sponsorship)\b/i.test(String(job.description || ''));
  if (authenticity !== 'confirmed' || (needsVisa && visa !== 'confirmed') || (localSaudiRole && !localIqamaTransferConfirmed)) {
    return { status: 'review', visa, authenticity, role, reasons };
  }
  return { status: 'pass', visa, authenticity, role, reasons };
}

/** A listing only counts as live for one day after a successful page check. */
export function isFreshlyVerifiedLiveListing(job: Partial<JobItem>, now = Date.now()): boolean {
  if (job.liveness_status !== 'live' || !job.liveness_checked_at) return false;
  const checkedAt = Date.parse(job.liveness_checked_at);
  const age = now - checkedAt;
  return Number.isFinite(checkedAt) && age >= -5 * 60 * 1000 && age <= 24 * 60 * 60 * 1000;
}
