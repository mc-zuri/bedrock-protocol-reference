// The statuses of an item_stack_response (Mojang's ItemStackNetResult); the protocol names 0 and 1, and all of them from 1.26.40.

export const ItemStackResult = {
  Success: 0,
  Error: 1,
  InvalidRequestActionType: 2,
  ActionRequestNotAllowed: 3,
  ScreenHandlerEndRequestFailed: 4,
  ItemRequestActionHandlerCommitFailed: 5,
  InvalidRequestCraftActionType: 6,
  InvalidCraftRequest: 7,
  InvalidCraftRequestScreen: 8,
  InvalidCraftResult: 9,
  InvalidCraftResultIndex: 10,
  InvalidCraftResultItem: 11,
  InvalidItemNetId: 12,
  MissingCreatedOutputContainer: 13,
  FailedToSetCreatedItemOutputSlot: 14,
  RequestAlreadyInProgress: 15,
  FailedToInitSparseContainer: 16,
  ResultTransferFailed: 17,
  ExpectedItemSlotNotFullyConsumed: 18,
  ExpectedAnywhereItemNotFullyConsumed: 19,
  ItemAlreadyConsumedFromSlot: 20,
  ConsumedTooMuchFromSlot: 21,
  MismatchSlotExpectedConsumedItem: 22,
  MismatchSlotExpectedConsumedItemNetIdVariant: 23,
  FailedToMatchExpectedSlotConsumedItem: 24,
  FailedToMatchExpectedAllowedAnywhereConsumedItem: 25,
  ConsumedItemOutOfAllowedSlotRange: 26,
  ConsumedItemNotAllowed: 27,
  PlayerNotInCreativeMode: 28,
  InvalidExperimentalRecipeRequest: 29,
  FailedToCraftCreative: 30,
  FailedToGetLevelRecipe: 31,
  FailedToFindRecipeByNetId: 32,
  MismatchedCraftingSize: 33,
  MissingInputSparseContainer: 34,
  MismatchedRecipeForInputGridItems: 35,
  EmptyCraftResults: 36,
  FailedToEnchant: 37,
  MissingInputItem: 38,
  InsufficientPlayerLevelToEnchant: 39,
  MissingMaterialItem: 40,
  MissingActor: 41,
  UnknownPrimaryEffect: 42,
  PrimaryEffectOutOfRange: 43,
  PrimaryEffectUnavailable: 44,
  SecondaryEffectOutOfRange: 45,
  SecondaryEffectUnavailable: 46,
  DstContainerEqualToCreatedOutputContainer: 47,
  DstContainerAndSlotEqualToSrcContainerAndSlot: 48,
  FailedToValidateSrcSlot: 49,
  FailedToValidateDstSlot: 50,
  InvalidAdjustedAmount: 51,
  InvalidItemSetType: 52,
  InvalidTransferAmount: 53,
  CannotSwapItem: 54,
  CannotPlaceItem: 55,
  UnhandledItemSetType: 56,
  InvalidRemovedAmount: 57,
  InvalidRegion: 58,
  CannotDropItem: 59,
  CannotDestroyItem: 60,
  InvalidSourceContainer: 61,
  ItemNotConsumed: 62,
  InvalidNumCrafts: 63,
  InvalidCraftResultStackSize: 64,
  CannotRemoveItem: 65,
  CannotConsumeItem: 66,
  ScreenStackError: 67
} as const
export type ItemStackResult = (typeof ItemStackResult)[keyof typeof ItemStackResult]

const RESULTS: Readonly<Record<number, string>> = Object.fromEntries(Object.entries(ItemStackResult).map(([name, code]) => [code, name]))

const NUMBERS: ReadonlyMap<string, number> = new Map([['ok', 0], ...Object.entries(ItemStackResult).map(([name, code]): [string, number] =>
  [name.replace(/(?!^)[A-Z]/g, '_$&').toLowerCase(), code])])

/** The status of a name in the protocol. */
export const resultNumber = (name: string): number => NUMBERS.get(name) ?? ItemStackResult.Error

export const resultName = (status: number): string => RESULTS[status] ?? `status ${status}`
