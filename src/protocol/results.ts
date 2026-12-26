// The statuses of an item_stack_response (Mojang's ItemStackNetResult); the protocol only names 0 and 1.

const RESULTS = [
  'Success', 'Error', 'InvalidRequestActionType', 'ActionRequestNotAllowed', 'ScreenHandlerEndRequestFailed',
  'ItemRequestActionHandlerCommitFailed', 'InvalidRequestCraftActionType', 'InvalidCraftRequest', 'InvalidCraftRequestScreen',
  'InvalidCraftResult', 'InvalidCraftResultIndex', 'InvalidCraftResultItem', 'InvalidItemNetId', 'MissingCreatedOutputContainer',
  'FailedToSetCreatedItemOutputSlot', 'RequestAlreadyInProgress', 'FailedToInitSparseContainer', 'ResultTransferFailed',
  'ExpectedItemSlotNotFullyConsumed', 'ExpectedAnywhereItemNotFullyConsumed', 'ItemAlreadyConsumedFromSlot',
  'ConsumedTooMuchFromSlot', 'MismatchSlotExpectedConsumedItem', 'MismatchSlotExpectedConsumedItemNetIdVariant',
  'FailedToMatchExpectedSlotConsumedItem', 'FailedToMatchExpectedAllowedAnywhereConsumedItem', 'ConsumedItemOutOfAllowedSlotRange',
  'ConsumedItemNotAllowed', 'PlayerNotInCreativeMode', 'InvalidExperimentalRecipeRequest', 'FailedToCraftCreative',
  'FailedToGetLevelRecipe', 'FailedToFindRecipeByNetId', 'MismatchedCraftingSize', 'MissingInputSparseContainer',
  'MismatchedRecipeForInputGridItems', 'EmptyCraftResults', 'FailedToEnchant', 'MissingInputItem',
  'InsufficientPlayerLevelToEnchant', 'MissingMaterialItem', 'MissingActor', 'UnknownPrimaryEffect', 'PrimaryEffectOutOfRange',
  'PrimaryEffectUnavailable', 'SecondaryEffectOutOfRange', 'SecondaryEffectUnavailable', 'DstContainerEqualToCreatedOutputContainer',
  'DstContainerAndSlotEqualToSrcContainerAndSlot', 'FailedToValidateSrcSlot', 'FailedToValidateDstSlot', 'InvalidAdjustedAmount',
  'InvalidItemSetType', 'InvalidTransferAmount', 'CannotSwapItem', 'CannotPlaceItem', 'UnhandledItemSetType', 'InvalidRemovedAmount',
  'InvalidRegion', 'CannotDropItem', 'CannotDestroyItem', 'InvalidSourceContainer', 'ItemNotConsumed', 'InvalidNumCrafts',
  'InvalidCraftResultStackSize', 'CannotRemoveItem', 'CannotConsumeItem', 'ScreenStackError'
]

export const resultName = (status: number): string => RESULTS[status] ?? `status ${status}`
