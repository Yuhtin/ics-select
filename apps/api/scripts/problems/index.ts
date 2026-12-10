import type { ProblemSeed } from './types';
import { threeSum } from './3sum';
import { bestTimeToBuyAndSellStock } from './best-time-to-buy-and-sell-stock';
import { binarySearch } from './binary-search';
import { carFleet } from './car-fleet';
import { combinationSum } from './combination-sum';
import { combinationSumII } from './combination-sum-ii';
import { containerWithMostWater } from './container-with-most-water';
import { containsDuplicate } from './contains-duplicate';
import { courseSchedule } from './course-schedule';
import { dailyTemperatures } from './daily-temperatures';
import { evaluateReversePolishNotation } from './evaluate-reverse-polish-notation';
import { findMinimumInRotatedSortedArray } from './find-minimum-in-rotated-sorted-array';
import { findTheDuplicateNumber } from './find-the-duplicate-number';
import { generateParentheses } from './generate-parentheses';
import { groupAnagrams } from './group-anagrams';
import { happyNumber } from './happy-number';
import { insertIntervalProblem } from './insert-interval';
import { kClosestPointsToOrigin } from './k-closest-points-to-origin';
import { kokoEatingBananas } from './koko-eating-bananas';
import { kthLargestElementInAnArray } from './kth-largest-element-in-an-array';
import { largestRectangleInHistogram } from './largest-rectangle-in-histogram';
import { lastStoneWeight } from './last-stone-weight';
import { letterCombinationsOfAPhoneNumber } from './letter-combinations-of-a-phone-number';
import { longestConsecutiveSequence } from './longest-consecutive-sequence';
import { longestRepeatingCharacterReplacement } from './longest-repeating-character-replacement';
import { longestSubstringWithoutRepeatingCharacters } from './longest-substring-without-repeating-characters';
import { maxAreaOfIsland } from './max-area-of-island';
import { medianOfTwoSortedArrays } from './median-of-two-sorted-arrays';
import { mergeIntervalsProblem } from './merge-intervals';
import { minimumIntervalToIncludeEachQuery } from './minimum-interval-to-include-each-query';
import { minimumWindowSubstring } from './minimum-window-substring';
import { multiplyStrings } from './multiply-strings';
import { nQueens } from './n-queens';
import { nonOverlappingIntervals } from './non-overlapping-intervals';
import { numberOfIslands } from './number-of-islands';
import { pacificAtlanticWaterFlow } from './pacific-atlantic-water-flow';
import { palindromePartitioning } from './palindrome-partitioning';
import { permutationInString } from './permutation-in-string';
import { permutations } from './permutations';
import { plusOne } from './plus-one';
import { productOfArrayExceptSelf } from './product-of-array-except-self';
import { redundantConnection } from './redundant-connection';
import { rottingOranges } from './rotting-oranges';
import { searchA2dMatrix } from './search-a-2d-matrix';
import { searchInRotatedSortedArray } from './search-in-rotated-sorted-array';
import { slidingWindowMaximum } from './sliding-window-maximum';
import { spiralMatrix } from './spiral-matrix';
import { subsets } from './subsets';
import { subsetsII } from './subsets-ii';
import { topKFrequentElements } from './top-k-frequent-elements';
import { trappingRainWater } from './trapping-rain-water';
import { twoSum } from './two-sum';
import { twoSumII } from './two-sum-ii-input-array-is-sorted';
import { validAnagram } from './valid-anagram';
import { validPalindrome } from './valid-palindrome';
import { validParentheses } from './valid-parentheses';
import { validSudoku } from './valid-sudoku';
import { wordSearch } from './word-search';

export const PROBLEMS: ProblemSeed[] = [
  twoSum,
  groupAnagrams,
  topKFrequentElements,
  productOfArrayExceptSelf,
  validAnagram,
  containsDuplicate,
  validPalindrome,
  bestTimeToBuyAndSellStock,
  validParentheses,
  plusOne,
  longestConsecutiveSequence,
  containerWithMostWater,
  twoSumII,
  threeSum,
  validSudoku,
  longestSubstringWithoutRepeatingCharacters,
  longestRepeatingCharacterReplacement,
  permutationInString,
  evaluateReversePolishNotation,
  generateParentheses,
  insertIntervalProblem,
  mergeIntervalsProblem,
  nonOverlappingIntervals,
  trappingRainWater,
  minimumWindowSubstring,
  slidingWindowMaximum,
  carFleet,
  dailyTemperatures,
  largestRectangleInHistogram,
  binarySearch,
  findMinimumInRotatedSortedArray,
  kokoEatingBananas,
  searchInRotatedSortedArray,
  searchA2dMatrix,
  findTheDuplicateNumber,
  combinationSum,
  combinationSumII,
  letterCombinationsOfAPhoneNumber,
  permutations,
  subsets,
  subsetsII,
  medianOfTwoSortedArrays,
  palindromePartitioning,
  wordSearch,
  nQueens,
  minimumIntervalToIncludeEachQuery,
  happyNumber,
  multiplyStrings,
  spiralMatrix,
  numberOfIslands,
  maxAreaOfIsland,
  rottingOranges,
  pacificAtlanticWaterFlow,
  courseSchedule,
  redundantConnection,
  kthLargestElementInAnArray,
  lastStoneWeight,
  kClosestPointsToOrigin,
];
