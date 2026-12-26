# Requests of the vanilla client

Recorded on 1.21.93, the shortest one of each action. Made by `npm run docs` from `test/scenarios`: do not edit it. The
bytes are the packet, from its id on.

## applyPattern

`client.act('applyPattern', {"pattern":"bo","to":{"container":"cursor","slot":0}})`, with the screen `loom` open

Before: ui 9: 1 banner, stack 2250; ui 10: 1 red_dye, stack 2252

Request -2379

1. `craft_loom_request` times 1, pattern bo
2. `results_deprecated` times 1, items: 1 banner with Patterns and Type
3. `consume` 1, from loom_input 9 (stack 2250)
4. `consume` 1, from loom_dye 10 (stack 2252)
5. `take` 1, from creative_output 50 (stack -2379), to cursor 0 (stack 0)

```
9301019525051102626f011301b00901000f0045ffff010a00000908005061747465726e730a01000000030500436f6c6f7201000000080700506174
7465726e0200626f000304005479706500000000000000000000000000010501290009942305012a000a982300013c003295253b00000000ffffffff
```

## combineInAnvil

`client.act('combineInAnvil', {"count":2})`, with the screen `anvil` open

Before: ui 1: 1 iron_sword, stack 2685; ui 2: 2 iron_ingot, stack 2687

Request -3289

1. `optional` recipe 0
2. `consume` 2, from anvil_material 2 (stack 2687)
3. `consume` 1, from anvil_input 1 (stack 2685)
4. `place` 1, from creative_output 50 (stack -3289), to hotbar_and_inventory 0 (stack 0)

```
930101b133040f00000000000502010002fe290501000001fa2901013c0032b1330c00000000ffffffff
```

## craftFromBook

`client.act('craftFromBook', {"recipe":592,"times":1})`, with the screen `inventory` open

Before: inventory 0: 1 empty_map, stack 94; inventory 1: 1 compass, stack 96

Request -43

1. `craft_recipe_auto` recipe 592, times 1, ingredients: 1 empty_map, 1 compass
2. `results_deprecated` times 1, items: 1 empty_map
3. `consume` 1, from hotbar_and_inventory 0 (stack 94)
4. `consume` 1, from hotbar_and_inventory 1 (stack 96)
5. `place` 1, from creative_output 50 (stack -43), to hotbar_and_inventory 0 (stack -43)

```
93010155050dd00401010201250201000201a101ff7f021301ca08010002000a000000000000000000000105010c0000bc0105010c0001c00101013c
0032550c00005500ffffffff
```

## craftFromGrid

`client.act('craftFromGrid', {"recipe":3089,"times":1,"to":{"container":"cursor","slot":0}})`, with the screen `inventory` open

Before: ui 28: 1 bed, stack 712; ui 29: 1 ink_sac, stack 714

Request -275

1. `craft_recipe` recipe 3089, times 1
2. `results_deprecated` times 1, items: 1 bed
3. `consume` 1, from crafting_input 28 (stack 712)
4. `consume` 1, from crafting_input 29 (stack 714)
5. `take` 1, from creative_output 50 (stack -275), to cursor 0 (stack 0)

```
930101a504050c9118011301f80601000f000a000000000000000000000105010d001c900b05010d001d940b00013c0032a5043b00000000ffffffff
```

## cutStone

`client.act('cutStone', {"recipe":357,"times":1,"to":{"container":"cursor","slot":0}})`, with the screen `stonecutter` open

Before: ui 3: 4 stone, stack 2671

Request -3245

1. `craft_recipe` recipe 357, times 1
2. `consume` 1, from stonecutter_input 3 (stack 2671)
3. `take` 2, from creative_output 50 (stack -3245), to cursor 0 (stack 0)

```
930101d932030ce502010501350003de2900023c0032d9323b00000000ffffffff
```

## drawMap

`client.act('drawMap', {"to":{"container":"cursor","slot":0}})`, with the screen `cartography` open

Before: ui 12: 4 paper, stack 2677

Request -3261, names: ""

1. `optional` recipe 633
2. `consume` 1, from cartography_input 12 (stack 2677)
3. `take` 1, from creative_output 50 (stack -3261), to cursor 0 (stack 0)

```
930101f932030ff90400000000050137000cea2900013c0032f9323b00000001000a000000
```

## drop

`client.act('drop', {"from":{"container":"cursor","slot":0},"count":10,"randomly":false})`, with the screen `container` open

Before: ui 0: 10 oak_planks, stack 2778

Request -3553

1. `drop` 10, from cursor 0 (stack 2778)

```
930101c13701030a3b0000b42b0000ffffffff
```

## enchantItem

`client.act('enchantItem', {"offer":1})`, with the screen `enchantment` open

Before: ui 14: 1 iron_sword, stack 2792; ui 15: 3 lapis_lazuli, stack 2794

Request -3597

1. `craft_recipe` recipe 3269, times 1
2. `results_deprecated` times 1, items: 1 iron_sword with Damage and ench
3. `consume` 1, from enchanting_input 14 (stack 2792)
4. `place` 1, from creative_output 50 (stack -3597), to enchanting_input 14 (stack -3597)
5. `consume` 2, from enchanting_lapis 15 (stack 2794)

```
9301019938050cc51901130196050100000038ffff010a000003060044616d61676500000000090400656e63680a0100000002020069640b00020300
6c766c02000000000000000000000001050116000ed02b01013c0032993816000e9938050217000fd42b00ffffffff
```

## grind

`client.act('grind', {"to":{"container":"cursor","slot":0}})`, with the screen `grindstone` open

Before: ui 16: 1 iron_sword, stack 2803

Request -3623

1. `craft_grindstone_request` recipe -3621, times 1
2. `results_deprecated` times 1, items: 1 iron_sword with Damage and RepairCost
3. `consume` 1, from grindstone_input 16 (stack 2803)
4. `take` 1, from creative_output 50 (stack -3623), to cursor 0 (stack 0)

```
930101cd380410c938010013019605010000002dffff010a000003060044616d61676500000000030a00526570616972436f73740000000000000000
0000000000010501320010e62b00013c0032cd383b00000000ffffffff
```

## move

`client.act('move', {"from":{"container":"anvil_input","slot":1},"to":{"container":"hotbar_and_inventory","slot":0},"count":1})`, with the screen `anvil` open

Before: ui 1: 1 iron_sword, stack 2331

Request -2549

1. `place` 1, from anvil_input 1 (stack 2331), to hotbar_and_inventory 0 (stack 0)

```
930101e927010101000001b6240c00000000ffffffff
```

## payBeacon

`client.act('payBeacon', {"primary":1,"secondary":0})`, with the screen `beacon` open

Before: ui 27: 1 iron_ingot, stack 2809; open 0: 1 iron_ingot, stack 2809

Request -3637

1. `beacon_payment` effects 1 and 0
2. `destroy` 1, from beacon_payment 27 (stack 2809)

```
930101e938020a0200040108001bf22b00ffffffff
```

## smithItem

`client.act('smithItem', {"to":{"container":"cursor","slot":0}})`, with the screen `smithing_table` open

Before: ui 53: 1 netherite_upgrade_smithing_template, stack 2662; ui 51: 1 diamond_axe, stack 2664; ui 52: 1 netherite_ingot, stack 2666

Request -3237

1. `craft_recipe` recipe 1021, times 1
2. `results_deprecated` times 1, items: 1 netherite_axe with Damage
3. `consume` 1, from smithing_table_template 53 (stack 2662)
4. `consume` 1, from smithing_table_input 51 (stack 2664)
5. `consume` 1, from smithing_table_material 52 (stack 2666)
6. `take` 1, from creative_output 50 (stack -3237), to cursor 0 (stack 0)

```
930101c932060cfd07011301860a010000001cffff010a000003060044616d616765000000000000000000000000000105013d0035cc290501030033
d0290501040034d42900013c0032c9323b00000000ffffffff
```
