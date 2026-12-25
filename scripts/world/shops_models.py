"""Objets scannés qui garnissent les vitrines (Poly Haven, CC0).

clé : (modèle, triangles visés, fragments de noms des objets retenus (« = » : nom exact), ou None pour tout garder)
"""
MODELS = dict(
    camera=("Camera_01", 1100, None), movie_camera=("vintage_video_camera", 1100, None),
    frame_a=("standing_picture_frame_01", 120, None), frame_b=("standing_picture_frame_02", 120, None),
    frame_c=("hanging_picture_frame_02", 120, None), frame_d=("hanging_picture_frame_03", 400, None),
    frame_e=("fancy_picture_frame_01", 300, None), console=("ClassicConsole_01", 1400, None),
    coffee_cart=("CoffeeCart_01", 2600, None), round_table=("round_wooden_table_01", 500, None),
    chair=("dining_chair_02", 560, None), lamp_metal=("hanging_industrial_lamp", 950, None),
    lamp_globe=("modern_ceiling_lamp_01", 500, None), tea_set=("tea_set_01", 950, None),
    cake_berry=("strawberry_chocolate_cake", 1200, None), cake_carrot=("carrot_cake", 800, None),
    croissant=("croissant", 200, None), plant_a=("potted_plant_01", 2000, None), plant_b=("potted_plant_02", 2000, None),
    vase_a=("ceramic_vase_01", 140, None), vase_b=("ceramic_vase_02", 140, None), vase_c=("ceramic_vase_03", 80, None),
    vase_d=("ceramic_vase_04", 160, None), vase_blue=("antique_ceramic_vase_01", 420, None),
    watering_can=("watering_can_metal_01", 700, None), basket=("wicker_basket_01", 560, None), hamper=("wicker_basket_02", 900, None),
    books_old=("book_encyclopedia_set_01", 360, None),
    register=("CashRegister_01", 900, None),
    wine_a=("wine_bottles_01", 230, ["alsace"]), wine_b=("wine_bottles_01", 230, ["bordeaux"]),
    wine_c=("wine_bottles_01", 230, ["burgundy"]), wine_d=("wine_bottles_01", 230, ["champagne"]), pot_brass=("brass_pot_01", 240, None), pot_enamel=("pot_enamel_01", 300, None),
    bowl=("wooden_bowl_02", 130, None), bar_stool=("bar_chair_round_01", 1000, None),
    apple=("food_apple_01", 80, None), avocado=("food_avocado_01", 60, None), lemon=("lemon", 60, None),
    pears=("food_pears_asian_01", 200, None), sweet_potato=("sweet_potato", 60, None), onion=("yellow_onion", 80, None),
    pomegranate=("food_pomegranate_01", 90, None), bananas=("bananas", 420, ["bunch"]), crate=("wooden_crate_01", 300, None),
    laptop=("classic_laptop", 800, None), tv=("Television_01", 800, None), desk=("metal_office_desk", 600, None),
    desk_lamp=("desk_lamp_arm_01", 800, None), lounge=("mid_century_lounge_chair", 1100, None),
    armchair=("modern_arm_chair_01", 800, None), low_table=("modern_coffee_table_01", 200, None),
    cabinet=("modern_wooden_cabinet", 2200, None), sofa=("sofa_02", 1200, None), side_table=("side_table_01", 140, None),
    cleaner_a=("multi_cleaner_bottle", 240, None), cleaner_b=("bleach_bottle", 240, None), cleaner_c=("all_purpose_cleaner", 260, None),
    tool_chest=("metal_tool_chest", 800, None), tyre=("old_tyre", 460, None), ladder=("wooden_ladder", 260, None),
    bust=("marble_bust_01", 900, None), suitcase=("vintage_suitcase", 500, ["_01_"]), clock=("wall_clock", 260, None),
    bun=("hamburger_buns", 90, ["_01"]),
    anthurium_b=("anthurium_botany_01", 1500, ["_b"]),
    anthurium_c=("anthurium_botany_01", 900, ["_c"]), calathea=("calathea_orbifolia_01", 1500, ["_01_a"]),
    calathea_b=("calathea_orbifolia_01", 900, ["_01_b"]), gazania_a=("flower_gazania", 1100, ["_e_"]),
    gazania_b=("flower_gazania", 1400, ["_g_"]), gazania_c=("flower_gazania", 1500, ["_h_"]),
    empodium_a=("flower_empodium", 700, ["_a_"]), empodium_b=("flower_empodium", 700, ["_b_"]),
)
# Objets vus de près : une case de 1024.
BIG = {"exterior_aircon_unit", "utility_box_02", "metal_trash_can", "planter_box_01", "small_lpg_tank", "korean_public_payphone_01"}
# Découpes déclarées à tort comme transparentes.
CUTOUT = {"flower_empodium", "exterior_aircon_unit_02", "exterior_aircon_unit_rusted_02", "plastic_crate_02", "plastic_broom_bristles"}

# Objets scannés posés dans la rue, réunis dans leur propre atlas (matériaux « kit » et « kit_leaf »).
KIT = dict(
    ac=("exterior_aircon_unit", 1000, ["=exterior_aircon_unit"]), ac_rust=("exterior_aircon_unit", 1000, ["=exterior_aircon_unit_rusted"]),
    bag=("trashbag", 800, None), carton=("cardboard_box_01", 260, None),
    crate_y=("plastic_crate_02", 900, None), crate_r=("plastic_crate_03", 900, None), cctv_b=("security_camera_01", 700, None),
    utility=("utility_box_01", 900, None), plant=("potted_plant_04", 800, None), stool=("metal_stool_01", 450, None),
    wall_lamp=("industrial_wall_lamp", 700, None), flood=("security_light", 500, None), power=("power_box_01", 1500, None),
    box_grey=("utility_box_02", 800, None), hose=("garden_hose_wall_mounted_01", 1300, None), lpg=("small_lpg_tank", 1100, None),
    monobloc=("plastic_monobloc_chair_01", 900, None), crate_wood=("wooden_crate_02", 500, None), planter=("planter_box_01", 900, None),
    pot_clay=("planter_pot_clay", 300, None), bin=("metal_trash_can", 1300, ["=metal_trash_can", "=metal_trash_can_lid", "=metal_trash_can_handle_left", "=metal_trash_can_handle_right"]),
    broom=("plastic_broom", 500, None), wet=("WetFloorSign_01", 228, None), bucket=("wooden_bucket_01", 500, None), jerrycan=("plastic_jerrycan", 500, None),
    payphone=("korean_public_payphone_01", 3400, None), chalkboard=("standing_chalkboard_01", 700, None), trolley=("hand_truck", 1400, None),
    fern_a=("fern_02", 800, ["_a"]), fern_b=("fern_02", 600, ["_c"]), weed_a=("weed_plant_02", 320, ["_a_"]), weed_b=("weed_plant_02", 240, ["_b_"]),
    cctv=("security_camera_02", 700, None), stool_wood=("folding_wooden_stool", 700, None), barrel=("barrel_03", 500, None),
)
