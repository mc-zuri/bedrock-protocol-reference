# Requests of the vanilla client

Recorded on 1.26.70, the shortest one of each action. Made by `npm run docs` from `test/fixtures`: do not edit it. The
bytes are the packet, from its id on; the fixtures also have every packet as minecraft-data reads it.

## applyPattern

`client.stacks.act('applyPattern', {"pattern":"bo","to":{"container":"cursor","slot":0}})`, with the screen `loom` open

Before: ui 9: 1 banner, stack 2288; ui 10: 1 red_dye, stack 2290

Request -2459

1. `craft_loom_request` times 1, pattern bo
2. `results_deprecated` times 1, items: 1 banner with Patterns and Type
3. `consume` 1, from loom_input 9 (stack 2288)
4. `consume` 1, from loom_dye 10 (stack 2290)
5. `take` 1, from creative_output 50 (stack -2459), to cursor 0 (stack 0)

Response to -2459: accepted

- loom_input 9: empty
- loom_dye 10: empty
- cursor 0: 1, stack 2291

After: ui 0: 1 banner, stack 2291; ui 10: empty; ui 9: empty

The request:

```
930101b526050f1102626f011214010101106d696e6563726166743a62616e6e65721e01000045ffff010a00000908005061747465726e730a010000
00030500436f6c6f72010000000807005061747465726e0200626f00030400547970650000000000000000000000000001050501290009f008000005
05012a000af20800000000013c003265f6ffff3b00000000000000ffffffff
```

## buy

`client.stacks.act('buy', {"offer":0,"times":1,"to":{"container":"cursor","slot":0}})`, with the screen `trading` open

Before: ui 4: 64 wheat, stack 66

Request -17

1. `craft_recipe` recipe 4825, times 1
2. `results_deprecated` times 1, items: 1 emerald
3. `consume` 1, from trade2_ingredient1 4 (stack 66)
4. `take` 1, from creative_output 50 (stack -17), to cursor 0 (stack 0)

Response to -17: accepted

- trade2_ingredient1 4: 63, stack 66
- cursor 0: 1, stack 67

After: ui 0: 1 emerald, stack 67; ui 4: 63 wheat, stack 66

The request:

```
93010121040a0cd925011214010101116d696e6563726166743a656d6572616c64000100000a00000000000000000000010505012f00044200000000
00013c0032efffffff3b00000000000000ffffffff
```

## combineInAnvil

`client.stacks.act('combineInAnvil', {"count":2})`, with the screen `anvil` open

Before: ui 1: 1 iron_sword, stack 2725; ui 2: 2 iron_ingot, stack 2727

Request -3369

1. `optional` recipe 0
2. `consume` 2, from anvil_material 2 (stack 2727)
3. `consume` 1, from anvil_input 1 (stack 2725)
4. `place` 1, from creative_output 50 (stack -3369), to hotbar_and_inventory 0 (stack 0)

Response to -3369: accepted

- anvil_material 2: empty
- anvil_input 1: empty
- hotbar_and_inventory 0: 1, stack 2728

After: inventory 0: 1 iron_sword, stack 2728; ui 1: empty; ui 2: empty

The request:

```
930101d134040d0f0000000000050502010002a70a0000050501000001a50a00000101013c0032d7f2ffff0c00000000000000ffffffff
```

## craftFromBook

`client.stacks.act('craftFromBook', {"recipe":2716,"times":1})`, with the screen `inventory` open

Before: inventory 0: 1 acacia_planks, stack 2

Request -3

1. `craft_recipe_auto` recipe 2716, times 1, ingredients: 1 acacia_planks
2. `results_deprecated` times 1, items: 1 acacia_button
3. `consume` 1, from hotbar_and_inventory 0 (stack 2)
4. `place` 1, from creative_output 50 (stack -3), to hotbar_and_inventory 0 (stack -3)

Response to -3: accepted

- hotbar_and_inventory 0: 1, stack 3

After: inventory 0: 1 acacia_button, stack 3

The request:

```
93010105040b0d9c1501010101176d696e6563726166743a6163616369615f706c616e6b730001001214010101176d696e6563726166743a61636163
69615f627574746f6e000100d0beca480a00000000000000000000010505010c0000020000000101013c0032fdffffff0c0000fdffffff00ffffffff
```

## craftFromGrid

`client.stacks.act('craftFromGrid', {"recipe":2098,"times":1,"to":{"container":"cursor","slot":0}})`, with the screen `inventory` open

Before: ui 28: 1 bed, stack 899; ui 29: 1 ink_sac, stack 901

Request -587

1. `craft_recipe` recipe 2098, times 1
2. `results_deprecated` times 1, items: 1 bed
3. `consume` 1, from crafting_input 28 (stack 899)
4. `consume` 1, from crafting_input 29 (stack 901)
5. `take` 1, from creative_output 50 (stack -587), to cursor 0 (stack 0)

Response to -587: accepted

- crafting_input 28: empty
- crafting_input 29: empty
- cursor 0: 1, stack 902

After: ui 0: 1 bed, stack 902; ui 28: empty; ui 29: empty

The request:

```
9301019509050a0cb2100112140101010d6d696e6563726166743a6265641e0100000a00000000000000000000010505010d001c830300000505010d
001d850300000000013c0032b5fdffff3b00000000000000ffffffff
```

## cutStone

`client.stacks.act('cutStone', {"recipe":3375,"times":4})`, with the screen `stonecutter` open

Before: ui 3: 4 stone, stack 2714

Request -3335

1. `craft_recipe` recipe 3375, times 4
2. `consume` 4, from stonecutter_input 3 (stack 2714)
3. `place` 8, from creative_output 50 (stack -3335), to hotbar_and_inventory 0 (stack 0)

Response to -3335: accepted

- stonecutter_input 3: empty
- hotbar_and_inventory 0: 8, stack 2715

After: inventory 0: 8 cobblestone_slab, stack 2715; ui 3: empty

The request:

```
9301018d34030a0caf1a040505043500039a0a00000101083c0032f9f2ffff0c00000000000000ffffffff
```

## drawMap

`client.stacks.act('drawMap', {"to":{"container":"cursor","slot":0}})`, with the screen `cartography` open

Before: ui 12: 4 paper, stack 2717

Request -3341, names: ""

1. `optional` recipe 4096
2. `consume` 1, from cartography_input 12 (stack 2717)
3. `take` 1, from creative_output 50 (stack -3341), to cursor 0 (stack 0)

Response to -3341: accepted

- cartography_input 12: 3, stack 2717
- cursor 0: 1, stack 2718

After: ui 0: 1 empty_map, stack 2718; ui 12: 3 paper, stack 2717

The request:

```
9301019934030d0f80200000000005050137000c9d0a00000000013c0032f3f2ffff3b00000000000001000a000000
```

## drop

`client.stacks.act('drop', {"from":{"container":"cursor","slot":0},"count":10,"randomly":false})`, with the screen `container` open

Before: ui 0: 10 oak_planks, stack 2818

Request -3633

1. `drop` 10, from cursor 0 (stack 2818)

Response to -3633: accepted

- cursor 0: empty

After: ui 0: empty

The request:

```
930101e1380103030a3b0000020b00000000ffffffff
```

## enchantItem

`client.stacks.act('enchantItem', {"offer":2})`, with the screen `enchantment` open

Before: ui 14: 1 iron_sword, stack 2837; ui 15: 3 lapis_lazuli, stack 2839

Request -3693

1. `craft_recipe` recipe 4834, times 1
2. `results_deprecated` times 1, items: 1 iron_sword with Damage and ench
3. `consume` 1, from enchanting_input 14 (stack 2837)
4. `place` 1, from creative_output 50 (stack -3693), to enchanting_input 14 (stack -3693)
5. `consume` 3, from enchanting_lapis 15 (stack 2839)

`player_enchant_options` from the server

Response to -3693: accepted

- enchanting_input 14: 1, stack 2840
- enchanting_lapis 15: empty

After: ui 14: 1 iron_sword, stack 2840; ui 15: empty

The request:

```
930101d939050a0ce225011214010101146d696e6563726166743a69726f6e5f73776f72640001000038ffff010a000003060044616d616765000000
00090400656e63680a01000000020200696411000203006c766c0100000000000000000000000105050116000e150b00000101013c003293f1ffff16
000e93f1ffff05050317000f170b000000ffffffff
```

## grind

`client.stacks.act('grind', {"to":{"container":"cursor","slot":0}})`, with the screen `grindstone` open

Before: ui 16: 1 iron_sword, stack 2843

Request -3703

1. `craft_grindstone_request` recipe -3701, times 1, cost 0
2. `results_deprecated` times 1, items: 1 iron_sword with Damage and RepairCost
3. `consume` 1, from grindstone_input 16 (stack 2843)
4. `take` 1, from creative_output 50 (stack -3703), to cursor 0 (stack 0)

Response to -3703: accepted

- grindstone_input 16: empty
- cursor 0: 1, stack 2844

After: ui 0: 1 iron_sword, stack 2844; ui 16: empty

The request:

```
930101ed39040e108bf1ffff01001214010101146d696e6563726166743a69726f6e5f73776f7264000100002dffff010a000003060044616d616765
00000000030a00526570616972436f737400000000000000000000000000010505013200101b0b00000000013c003289f1ffff3b00000000000000ff
ffffff
```

## move

`client.stacks.act('move', {"from":{"container":"anvil_input","slot":1},"to":{"container":"cursor","slot":0},"count":2})`, with the screen `anvil` open

Before: ui 1: 2 diamond, stack 118

Request -3

1. `take` 2, from anvil_input 1 (stack 118), to cursor 0 (stack 0)

Response to -3: accepted



After: nothing in the slots

The request:

```
9301010501000002000001760000003b00000000000000ffffffff
```

## payBeacon

`client.stacks.act('payBeacon', {"primary":1,"secondary":0})`, with the screen `beacon` open

Before: ui 27: 1 iron_ingot, stack 2849

Request -3717

1. `beacon_payment` effects 1 and 0
2. `destroy` 1, from beacon_payment 27 (stack 2849)

Response to -3717: accepted

- beacon_payment 27: empty

After: ui 27: empty

The request:

```
930101893a02080a020004040108001b210b000000ffffffff
```

## smithItem

`client.stacks.act('smithItem', {"to":{"container":"cursor","slot":0}})`, with the screen `smithing_table` open

Before: ui 53: 1 netherite_upgrade_smithing_template, stack 1125; ui 51: 1 diamond_horse_armor, stack 1127; ui 52: 1 netherite_ingot, stack 1129

Request -2017

1. `craft_recipe` recipe 3404, times 1
2. `results_deprecated` times 1, items: 1 netherite_horse_armor
3. `consume` 1, from smithing_table_template 53 (stack 1125)
4. `consume` 1, from smithing_table_input 51 (stack 1127)
5. `consume` 1, from smithing_table_material 52 (stack 1129)
6. `take` 1, from creative_output 50 (stack -2017), to cursor 0 (stack 0)

Response to -2017: accepted

- smithing_table_template 53: empty
- smithing_table_input 51: empty
- smithing_table_material 52: empty
- cursor 0: 1, stack 1130

After: ui 0: 1 netherite_horse_armor, stack 1130; ui 51: empty; ui 52: empty; ui 53: empty

The request:

```
930101c11f060a0ccc1a0112140101011f6d696e6563726166743a6e65746865726974655f686f7273655f61726d6f72000100000a00000000000000
000000010505013d00356504000005050103003367040000050501040034690400000000013c00321ff8ffff3b00000000000000ffffffff
```

## swap

`client.stacks.act('swap', {"from":{"container":"cursor","slot":0},"to":{"container":"hotbar","slot":2}})`, with the screen `brewing_stand` open

Before: inventory 2: 1 lingering_potion, stack 18; ui 0: 1 splash_potion, stack 11

Request -31

1. `swap` from cursor 0 (stack 11), to hotbar 2 (stack 18)

Response to -31: accepted

- cursor 0: 1, stack 18
- hotbar 2: 1, stack 11

After: inventory 2: 1 splash_potion, stack 11; ui 0: 1 lingering_potion, stack 18

The request:

```
9301013d0102023b00000b0000001c00021200000000ffffffff
```
