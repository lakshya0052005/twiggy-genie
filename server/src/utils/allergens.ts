const ALLERGEN_SYNONYMS: Record<string, string[]> = {
  peanut: ['peanut'],
  peanuts: ['peanut'],
  groundnut: ['peanut'],
  groundnuts: ['peanut'],
  tree_nut: ['tree_nut'],
  tree_nuts: ['tree_nut'],
  'tree nut': ['tree_nut'],
  'tree nuts': ['tree_nut'],
  treenut: ['tree_nut'],
  treenuts: ['tree_nut'],
  cashew: ['tree_nut'],
  cashews: ['tree_nut'],
  almond: ['tree_nut'],
  almonds: ['tree_nut'],
  walnut: ['tree_nut'],
  walnuts: ['tree_nut'],
  pistachio: ['tree_nut'],
  pistachios: ['tree_nut'],
  nuts: ['peanut', 'tree_nut'],
  nut: ['peanut', 'tree_nut'],
  dairy: ['dairy'],
  milk: ['dairy'],
  lactose: ['dairy'],
  egg: ['egg'],
  eggs: ['egg'],
  soy: ['soy'],
  soya: ['soy'],
  soybean: ['soy'],
  soybeans: ['soy'],
  gluten: ['gluten'],
  wheat: ['gluten'],
  shellfish: ['shellfish'],
  prawn: ['shellfish'],
  prawns: ['shellfish'],
  shrimp: ['shellfish'],
  crab: ['shellfish'],
  lobster: ['shellfish'],
  seafood: ['shellfish', 'fish'],
  fish: ['fish']
};

/**
 * Normalizes a user- or dataset-supplied allergen string into canonical allergen tokens.
 */
export function normalizeAllergenToken(raw: string): string[] {
  const cleaned = raw.trim().toLowerCase().replace(/-/g, '_').replace(/\s+/g, ' ');
  if (!cleaned) return [];
  if (ALLERGEN_SYNONYMS[cleaned]) {
    return ALLERGEN_SYNONYMS[cleaned];
  }
  const underscored = cleaned.replace(/\s+/g, '_');
  if (ALLERGEN_SYNONYMS[underscored]) {
    return ALLERGEN_SYNONYMS[underscored];
  }
  return [underscored];
}

export function normalizeAllergens(input?: readonly string[] | null): string[] {
  if (!Array.isArray(input)) return [];
  const set = new Set<string>();
  for (const item of input) {
    if (typeof item !== 'string') continue;
    for (const token of normalizeAllergenToken(item)) {
      set.add(token);
    }
  }
  return Array.from(set);
}
