import type { FrequencyTable } from "./builtin-frequencies";

export type { FrequencyTable };

export interface HardyWeinbergResult {
  cpra: number;
  perEthnicityResults: Record<
    string,
    { cpra: number; weight: number; locusProbabilities: Record<string, { pUnacc: number; pNo: number }> }
  >;
  locusProbabilities: Record<string, number>;
}

// Hardy-Weinberg CPRA Calculation Function
// Formula: CPRA = Σ_e w_e × (1 - Π_L (1 - Σ p_{e,L,u})²)
//
// The calculation is unchanged from the original calculator; the only difference is that the
// allele frequency table is passed in explicitly (it now comes from the active database dataset
// instead of a hard-coded constant).
export const calculateHardyWeinbergCPRA = (
  unacceptableAntigens: Record<string, string[]>,
  ethnicWeights: Record<string, number>,
  alleleFrequencies: FrequencyTable
): HardyWeinbergResult => {
  // Normalize ethnic weights
  const totalWeight = Object.values(ethnicWeights).reduce((sum, w) => sum + w, 0);
  const normalizedWeights: Record<string, number> = {};
  for (const [eth, w] of Object.entries(ethnicWeights)) {
    normalizedWeights[eth] = w / totalWeight;
  }

  const perEthnicityResults: Record<string, { cpra: number; weight: number; locusProbabilities: Record<string, { pUnacc: number; pNo: number }> }> = {};
  const aggregatedLocusProbabilities: Record<string, number[]> = {};
  let weightedCPRA = 0;

  // Calculate CPRA for each ethnicity
  for (const [ethnicity, weight] of Object.entries(normalizedWeights)) {
    const freqData = alleleFrequencies[ethnicity] || alleleFrequencies['Other'];
    let pNoAny = 1.0; // Probability of no unacceptable antigens at any locus
    const locusProbabilities: Record<string, { pUnacc: number; pNo: number }> = {};

    // For each locus with unacceptable antigens
    for (const [locus, antigens] of Object.entries(unacceptableAntigens)) {
      if (!antigens || antigens.length === 0) continue;

      const locusFreqs = freqData[locus] || {};
      
      // Sum frequencies of unacceptable antigens at this locus
      let pUnacc = 0;
      for (const antigen of antigens) {
        // Try exact match first, then try without leading zeros
        const freq = locusFreqs[antigen] || locusFreqs[antigen.replace(/^0+/, '')] || 0;
        pUnacc += freq;
      }
      
      // Bound to [0, 1]
      pUnacc = Math.min(1.0, Math.max(0, pUnacc));
      
      // Hardy-Weinberg: P(no unacceptable at this locus) = (1 - p_unacc)²
      const pNoLocus = Math.pow(1.0 - pUnacc, 2);
      pNoAny *= pNoLocus;

      locusProbabilities[locus] = { pUnacc, pNo: pNoLocus };
      
      if (!aggregatedLocusProbabilities[locus]) {
        aggregatedLocusProbabilities[locus] = [];
      }
      aggregatedLocusProbabilities[locus].push(1 - pNoLocus);
    }

    // CPRA for this ethnicity = 1 - P(no unacceptable at any locus)
    const cpraEthnicity = 1.0 - pNoAny;
    perEthnicityResults[ethnicity] = {
      cpra: cpraEthnicity * 100,
      weight,
      locusProbabilities
    };

    // Add weighted contribution
    weightedCPRA += weight * cpraEthnicity;
  }

  // Calculate average locus probabilities
  const locusProbabilities: Record<string, number> = {};
  for (const [locus, probs] of Object.entries(aggregatedLocusProbabilities)) {
    locusProbabilities[locus] = probs.reduce((a, b) => a + b, 0) / probs.length;
  }

  return {
    cpra: weightedCPRA * 100,
    perEthnicityResults,
    locusProbabilities
  };
};

/**
 * Lists the selected antigens that have no frequency in the given table for ANY population
 * group (they contribute 0 to the estimate). Uses the same matching rule as the calculation
 * (exact key, or key without leading zeros).
 */
export const findUncoveredAntigens = (
  unacceptableAntigens: Record<string, string[]>,
  alleleFrequencies: FrequencyTable
): string[] => {
  const groups = Object.values(alleleFrequencies);
  const uncovered: string[] = [];
  for (const [locus, antigens] of Object.entries(unacceptableAntigens)) {
    for (const antigen of antigens || []) {
      const stripped = antigen.replace(/^0+/, '');
      const covered = groups.some((freqData) => {
        const locusFreqs = freqData[locus] || {};
        return Boolean(locusFreqs[antigen] || locusFreqs[stripped]);
      });
      if (!covered) uncovered.push(`${locus} ${antigen}`);
    }
  }
  return uncovered;
};

/**
 * Population groups (with a non-zero weight) that the table cannot serve: no frequencies for the
 * group itself and no 'Other' group to fall back on. The calculation must not run in that case.
 */
export const findUnservedGroups = (
  ethnicWeights: Record<string, number>,
  alleleFrequencies: FrequencyTable
): string[] => {
  if (alleleFrequencies['Other']) return [];
  return Object.entries(ethnicWeights)
    .filter(([group, weight]) => weight > 0 && !alleleFrequencies[group])
    .map(([group]) => group);
};
