import type { ProblemSeed } from './types';
import { groupAnagrams } from './group-anagrams';
import { productOfArrayExceptSelf } from './product-of-array-except-self';
import { topKFrequentElements } from './top-k-frequent-elements';
import { twoSum } from './two-sum';

export const PROBLEMS: ProblemSeed[] = [twoSum, groupAnagrams, topKFrequentElements, productOfArrayExceptSelf];
