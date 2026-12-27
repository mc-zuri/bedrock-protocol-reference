import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  AIR_FACE, BannerPattern, BeaconEffect, BlockFace, BlockLayer, BrewingProperty, Dimension, EnchantOffer, FurnaceProperty,
  LoadingScreenType, isBlockFace, isBlockLayer, isDimension, isEnchantOffer, isHotbarSlot, toBlockLayer, toDimension
} from './enums.ts'

test('protocol enum constants have expected wire values', () => {
  assert.deepEqual(Object.values(BlockFace), [0, 1, 2, 3, 4, 5])
  assert.equal(AIR_FACE, 255)
  assert.deepEqual(Object.values(BlockLayer), [0, 1])
  assert.deepEqual(Object.values(Dimension), [0, 1, 2])
  assert.deepEqual(Object.values(BeaconEffect), [0, 1, 3, 5, 8, 10, 11])
  assert.deepEqual(Object.values(EnchantOffer), [0, 1, 2])
  assert.deepEqual(Object.values(LoadingScreenType), [0, 1, 2])
  assert.deepEqual(Object.values(FurnaceProperty), [0, 1, 2, 3, 4])
  assert.deepEqual(Object.values(BrewingProperty), [0, 1, 2])
  assert.equal(BannerPattern.Border, 'bo')
})

test('type guards and normalizers validate narrow ranges', () => {
  assert.deepEqual([isBlockFace(0), isBlockFace(5), isBlockFace(6), isBlockFace(-1), isBlockFace(1.5)], [true, true, false, false, false])
  assert.deepEqual([isBlockLayer(0), isBlockLayer(1), isBlockLayer(2)], [true, true, false])
  assert.deepEqual([isHotbarSlot(0), isHotbarSlot(8), isHotbarSlot(9), isHotbarSlot(-1)], [true, true, false, false])
  assert.deepEqual([isDimension(0), isDimension(2), isDimension(3)], [true, true, false])
  assert.deepEqual([isEnchantOffer(0), isEnchantOffer(2), isEnchantOffer(3)], [true, true, false])
  assert.deepEqual([toDimension(1), toDimension(99), toDimension('end'), toDimension('unknown', Dimension.Nether), toDimension(undefined)], [1, 0, 2, 1, 0])
  assert.deepEqual([toBlockLayer(0), toBlockLayer(1), toBlockLayer(undefined)], [0, 1, 0])
})
