extends Node3D

const GRAVITY := 10.5
const FALL_LIMIT := -18.0
const SEED_TOTAL := 6

var origin: XROrigin3D
var camera: XRCamera3D
var left_hand: XRController3D
var right_hand: XRController3D
var hud: Label3D
var xr_active := false
var elapsed := 0.0
var seed_count := 0
var checkpoint_index := 0
var player_velocity := Vector3.ZERO
var mouse_yaw := 0.0
var mouse_pitch := -0.12
var held_anchors: Dictionary = {}
var anchor_areas: Array[Area3D] = []
var seed_areas: Array[Area3D] = []
var island_centers: Array[Vector3] = []
var island_radii: Array[float] = []
var materials: Dictionary = {}
var finish_position := Vector3.ZERO
var finished := false


func _ready() -> void:
	_build_materials()
	_build_world()
	_build_player()
	_try_start_xr()
	_update_hud()


func _physics_process(delta: float) -> void:
	if finished:
		return

	elapsed += delta
	for anchor in anchor_areas:
		if is_instance_valid(anchor):
			anchor.rotate_y(delta * 0.8)
			var visual := anchor.get_node_or_null("Glow") as MeshInstance3D
			if visual:
				visual.position.y = 0.06 + sin(elapsed * 2.2 + anchor.position.z) * 0.08

	if not xr_active:
		_move_desktop(delta)

	var old_position := origin.global_position
	if not held_anchors.is_empty():
		_apply_grips()
		player_velocity = (origin.global_position - old_position) / maxf(delta, 0.001)
	else:
		player_velocity.y -= GRAVITY * delta
		origin.global_position += player_velocity * delta
		_snap_to_ground()

	if origin.global_position.y < FALL_LIMIT:
		_respawn()

	_check_seeds()
	_check_checkpoints()
	_check_finish()
	_update_hud()


func _unhandled_input(event: InputEvent) -> void:
	if xr_active:
		return
	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and event.pressed:
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	elif event is InputEventKey and event.keycode == KEY_ESCAPE and event.pressed:
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	elif event is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		mouse_yaw -= event.relative.x * 0.0025
		mouse_pitch = clampf(mouse_pitch - event.relative.y * 0.002, -1.05, 0.75)
		origin.rotation.y = mouse_yaw
		camera.rotation.x = mouse_pitch


func _build_materials() -> void:
	materials["rock"] = _material(Color("#51416f"))
	materials["rock_light"] = _material(Color("#80618f"))
	materials["moss"] = _material(Color("#3a8b69"), 0.12)
	materials["moss_light"] = _material(Color("#69bf83"), 0.08)
	materials["trunk"] = _material(Color("#70445f"))
	materials["leaf"] = _material(Color("#35aa86"), 0.08)
	materials["leaf_light"] = _material(Color("#9de477"), 0.12)
	materials["amber"] = _material(Color("#ffb650"), 0.0, Color("#ff9a37"))
	materials["cyan"] = _material(Color("#62f6e1"), 0.0, Color("#24e9d4"))
	materials["pink"] = _material(Color("#fd82c7"), 0.0, Color("#ff48b7"))
	materials["water"] = _material(Color("#4de9e2"), 0.15, Color("#27bfc9"))


func _material(color: Color, roughness := 0.72, emission := Color.BLACK) -> StandardMaterial3D:
	var result := StandardMaterial3D.new()
	result.albedo_color = color
	result.roughness = roughness
	if color.a < 1.0:
		result.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	if emission != Color.BLACK:
		result.emission_enabled = true
		result.emission = emission
		result.emission_energy_multiplier = 1.4
	return result


func _build_world() -> void:
	var world_environment := WorldEnvironment.new()
	var environment := Environment.new()
	environment.background_mode = Environment.BG_COLOR
	environment.background_color = Color("#17153a")
	environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	environment.ambient_light_color = Color("#b5a1dd")
	environment.ambient_light_energy = 0.72
	environment.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	environment.fog_enabled = true
	environment.fog_light_color = Color("#675d9e")
	environment.fog_density = 0.007
	environment.glow_enabled = true
	environment.glow_intensity = 0.55
	world_environment.environment = environment
	add_child(world_environment)

	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-42.0, -26.0, -18.0)
	sun.light_color = Color("#ffd2a0")
	sun.light_energy = 1.45
	sun.shadow_enabled = true
	sun.directional_shadow_max_distance = 55.0
	add_child(sun)

	var fill := DirectionalLight3D.new()
	fill.rotation_degrees = Vector3(-18.0, 142.0, 20.0)
	fill.light_color = Color("#8ee9dc")
	fill.light_energy = 0.45
	add_child(fill)

	var centers := [
		Vector3(0.0, 0.0, -1.2),
		Vector3(0.3, 1.35, -8.0),
		Vector3(-1.6, 2.55, -15.0),
		Vector3(1.7, 3.9, -22.0),
		Vector3(0.4, 5.0, -30.0)
	]
	var radii := [4.1, 2.7, 2.75, 2.7, 4.0]
	var top_colors := [
		Color("#36916f"),
		Color("#48a482"),
		Color("#478b8c"),
		Color("#776ca5"),
		Color("#54a87a")
	]
	island_centers.assign(centers)
	island_radii.assign(radii)
	for i in centers.size():
		_create_island(i, centers[i], radii[i], top_colors[i])

	_create_vine_anchor(Vector3(1.25, 2.1, -5.0), Vector3(0.4, 1.35, -8.0))
	_create_vine_anchor(Vector3(-1.5, 3.5, -12.0), Vector3(-1.6, 2.55, -15.0))
	_create_vine_anchor(Vector3(0.8, 4.95, -19.0), Vector3(1.7, 3.9, -22.0))
	_create_vine_anchor(Vector3(0.0, 6.35, -27.0), Vector3(0.4, 5.0, -30.0))

	_create_seed(Vector3(-1.1, 1.5, -2.0))
	_create_seed(Vector3(1.1, 2.85, -8.6))
	_create_seed(Vector3(-2.2, 4.0, -15.0))
	_create_seed(Vector3(0.2, 4.7, -21.2))
	_create_seed(Vector3(2.0, 6.0, -30.8))
	_create_seed(Vector3(-1.8, 6.0, -29.0))
	_create_finish_gate(Vector3(0.4, 5.0, -31.4))
	_create_clouds()


func _create_island(index: int, center: Vector3, radius: float, top_color: Color) -> void:
	var body := StaticBody3D.new()
	body.name = "CanopyIsland%d" % (index + 1)
	body.collision_layer = 1
	body.collision_mask = 0
	add_child(body)

	var collider := CollisionShape3D.new()
	var shape := CylinderShape3D.new()
	shape.radius = radius
	shape.height = 0.9
	collider.shape = shape
	collider.position = center + Vector3.DOWN * 0.45
	body.add_child(collider)

	var rock := CylinderMesh.new()
	rock.top_radius = radius
	rock.bottom_radius = radius * 0.67
	rock.height = 0.95
	rock.radial_segments = 9
	rock.rings = 2
	_add_mesh(body, rock, materials["rock"], center + Vector3.DOWN * 0.46)

	var ledge := CylinderMesh.new()
	ledge.top_radius = radius * 0.98
	ledge.bottom_radius = radius * 0.92
	ledge.height = 0.18
	ledge.radial_segments = 9
	_add_mesh(body, ledge, materials["rock_light"], center + Vector3.DOWN * 0.08)

	var turf := CylinderMesh.new()
	turf.top_radius = radius * 0.98
	turf.bottom_radius = radius * 0.92
	turf.height = 0.13
	turf.radial_segments = 9
	_add_mesh(body, turf, _material(top_color), center + Vector3.UP * 0.025)

	var rng := RandomNumberGenerator.new()
	rng.seed = 7261 + index * 149
	var tree_count := 5 if index == 0 or index == 4 else 3
	for tree_index in tree_count:
		var angle := rng.randf_range(0.0, TAU)
		var distance := rng.randf_range(radius * 0.34, radius * 0.67)
		var tree_pos := center + Vector3(cos(angle) * distance, 0.0, sin(angle) * distance)
		_create_tree(body, tree_pos, rng.randf_range(0.75, 1.2), index)

	for tuft_index in 12:
		var angle := (float(tuft_index) / 12.0) * TAU + rng.randf_range(-0.15, 0.15)
		var distance := radius * rng.randf_range(0.7, 0.9)
		var tuft := CylinderMesh.new()
		tuft.top_radius = 0.012
		tuft.bottom_radius = 0.045
		tuft.height = rng.randf_range(0.16, 0.3)
		tuft.radial_segments = 4
		var tuft_node := _add_mesh(
			body,
			tuft,
			materials["moss_light"],
			center + Vector3(cos(angle) * distance, 0.08, sin(angle) * distance)
		)
		tuft_node.rotation.z = rng.randf_range(-0.25, 0.25)
		tuft_node.rotation.x = rng.randf_range(-0.25, 0.25)

	var falls := 2 if index == 0 or index == 4 else 1
	for fall_index in falls:
		var angle := float(fall_index) * TAU / float(falls) + float(index) * 0.41
		var waterfall := CylinderMesh.new()
		waterfall.top_radius = 0.08
		waterfall.bottom_radius = 0.025
		waterfall.height = rng.randf_range(1.7, 2.6)
		waterfall.radial_segments = 6
		_add_mesh(
			body,
			waterfall,
			materials["water"],
			center + Vector3(cos(angle) * radius * 0.71, -1.8, sin(angle) * radius * 0.71)
		)

	_create_checkpoint_marker(center, radius, index)


func _create_tree(parent: Node3D, base: Vector3, size: float, island_index: int) -> void:
	var trunk := CylinderMesh.new()
	trunk.top_radius = 0.11 * size
	trunk.bottom_radius = 0.19 * size
	trunk.height = 1.2 * size
	trunk.radial_segments = 6
	_add_mesh(parent, trunk, materials["trunk"], base + Vector3.UP * 0.58 * size)

	var canopy_material: Material = materials["leaf_light"] if island_index == 4 else materials["leaf"]
	for i in 3:
		var canopy := SphereMesh.new()
		canopy.radius = 0.48 * size
		canopy.height = 0.78 * size
		canopy.radial_segments = 7
		canopy.rings = 4
		var offset := Vector3((i - 1) * 0.25 * size, 1.2 * size + (i % 2) * 0.22 * size, 0.0)
		var foliage := _add_mesh(parent, canopy, canopy_material, base + offset)
		foliage.scale = Vector3(1.0, 0.95, 1.0)


func _create_checkpoint_marker(center: Vector3, radius: float, index: int) -> void:
	if index == 0:
		return
	var post := CylinderMesh.new()
	post.top_radius = 0.045
	post.bottom_radius = 0.06
	post.height = 1.35
	post.radial_segments = 6
	_add_mesh(self, post, materials["amber"], center + Vector3(radius * 0.48, 0.7, 0.0))

	var banner := SphereMesh.new()
	banner.radius = 0.2
	banner.height = 0.2
	banner.radial_segments = 7
	_add_mesh(self, banner, materials["amber"], center + Vector3(radius * 0.48, 1.5, 0.0))


func _create_vine_anchor(position: Vector3, destination: Vector3) -> void:
	var anchor := Area3D.new()
	anchor.name = "VineGrip"
	anchor.position = position
	anchor.collision_layer = 2
	anchor.collision_mask = 0
	anchor.add_to_group("grip_anchor")
	add_child(anchor)

	var collision := CollisionShape3D.new()
	var sphere := SphereShape3D.new()
	sphere.radius = 0.32
	collision.shape = sphere
	anchor.add_child(collision)

	var orb := SphereMesh.new()
	orb.radius = 0.18
	orb.height = 0.36
	orb.radial_segments = 10
	orb.rings = 6
	var glow := _add_mesh(anchor, orb, materials["amber"], Vector3.ZERO)
	glow.name = "Glow"

	var halo := TorusMesh.new()
	halo.inner_radius = 0.23
	halo.outer_radius = 0.27
	halo.rings = 12
	halo.ring_segments = 6
	var halo_node := _add_mesh(anchor, halo, materials["cyan"], Vector3.ZERO)
	halo_node.rotation.x = deg_to_rad(72.0)

	anchor_areas.append(anchor)
	_create_vine_strand(position, destination)


func _create_vine_strand(from: Vector3, to: Vector3) -> void:
	var length := from.distance_to(to)
	var strand := CylinderMesh.new()
	strand.top_radius = 0.035
	strand.bottom_radius = 0.05
	strand.height = length
	strand.radial_segments = 5
	var node := _add_mesh(self, strand, materials["leaf_light"], (from + to) * 0.5)
	node.look_at(from, Vector3.UP)
	node.rotate_x(PI * 0.5)


func _create_seed(position: Vector3) -> void:
	var seed := Area3D.new()
	seed.name = "Sunseed"
	seed.position = position
	seed.collision_layer = 0
	seed.collision_mask = 0
	add_child(seed)
	var orb := SphereMesh.new()
	orb.radius = 0.16
	orb.height = 0.32
	orb.radial_segments = 9
	orb.rings = 5
	var orb_node := _add_mesh(seed, orb, materials["amber"], Vector3.ZERO)
	orb_node.name = "Glow"
	var ring := TorusMesh.new()
	ring.inner_radius = 0.21
	ring.outer_radius = 0.24
	ring.rings = 10
	ring.ring_segments = 5
	_add_mesh(seed, ring, materials["pink"], Vector3.ZERO)
	seed_areas.append(seed)


func _create_finish_gate(position: Vector3) -> void:
	finish_position = position + Vector3.UP * 1.6
	var arch := TorusMesh.new()
	arch.inner_radius = 1.05
	arch.outer_radius = 1.19
	arch.rings = 24
	arch.ring_segments = 8
	var gate := _add_mesh(self, arch, materials["cyan"], finish_position)
	gate.rotation.x = deg_to_rad(90.0)
	var heart := SphereMesh.new()
	heart.radius = 0.25
	heart.height = 0.5
	heart.radial_segments = 10
	_add_mesh(self, heart, materials["pink"], finish_position)

	var title := Label3D.new()
	title.text = "MOONBLOOM"
	title.font_size = 48
	title.outline_size = 8
	title.modulate = Color("#fff1cc")
	title.position = finish_position + Vector3.UP * 1.6
	title.rotation_degrees = Vector3(0.0, 180.0, 0.0)
	add_child(title)


func _create_clouds() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 991
	for i in 14:
		var cloud_position := Vector3(
			rng.randf_range(-12.0, 12.0),
			rng.randf_range(-1.0, 11.0),
			rng.randf_range(-34.0, 4.0)
		)
		for puff in 3:
			var mesh := SphereMesh.new()
			mesh.radius = rng.randf_range(0.55, 1.15)
			mesh.height = mesh.radius * 0.62
			mesh.radial_segments = 6
			mesh.rings = 3
			var offset := Vector3((puff - 1) * 0.62, rng.randf_range(-0.14, 0.14), 0.0)
			var node := _add_mesh(self, mesh, materials["rock_light"], cloud_position + offset)
			node.material_override = _material(Color(0.55, 0.57, 0.85, 0.22))
			node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF


func _build_player() -> void:
	origin = XROrigin3D.new()
	origin.name = "XROrigin3D"
	origin.position = island_centers[0] + Vector3(0.0, 0.03, 1.1)
	add_child(origin)

	camera = XRCamera3D.new()
	camera.name = "XRCamera3D"
	camera.position = Vector3(0.0, 1.65, 0.0)
	origin.add_child(camera)

	left_hand = _create_controller("LeftHand", &"left_hand", Color("#65f1dc"))
	right_hand = _create_controller("RightHand", &"right_hand", Color("#ffb650"))
	origin.add_child(left_hand)
	origin.add_child(right_hand)
	left_hand.button_pressed.connect(_on_hand_button_pressed.bind(left_hand))
	left_hand.button_released.connect(_on_hand_button_released.bind(left_hand))
	right_hand.button_pressed.connect(_on_hand_button_pressed.bind(right_hand))
	right_hand.button_released.connect(_on_hand_button_released.bind(right_hand))

	hud = Label3D.new()
	hud.name = "MonketHUD"
	hud.font_size = 36
	hud.outline_size = 8
	hud.modulate = Color("#fff5d8")
	hud.position = Vector3(-0.85, 0.35, -1.8)
	hud.pixel_size = 0.0018
	camera.add_child(hud)


func _create_controller(node_name: String, hand_tracker: StringName, tint: Color) -> XRController3D:
	var controller := XRController3D.new()
	controller.name = node_name
	controller.tracker = hand_tracker
	var palm := SphereMesh.new()
	palm.radius = 0.075
	palm.height = 0.12
	palm.radial_segments = 8
	var palm_node := _add_mesh(controller, palm, _material(tint, 0.3, tint), Vector3.ZERO)
	palm_node.name = "GripGlow"
	var ray := RayCast3D.new()
	ray.name = "AimRay"
	ray.target_position = Vector3(0.0, 0.0, -7.0)
	ray.collision_mask = 2
	ray.collide_with_areas = true
	ray.enabled = true
	controller.add_child(ray)
	return controller


func _try_start_xr() -> void:
	var xr_interface := XRServer.find_interface("OpenXR")
	if xr_interface and xr_interface.is_initialized():
		get_viewport().use_xr = true
		xr_active = true
	else:
		camera.position = Vector3(0.0, 1.65, 4.0)
		camera.rotation = Vector3(mouse_pitch, 0.0, 0.0)
		push_warning("OpenXR is not active; running the desktop preview.")


func _on_hand_button_pressed(button: StringName, hand: XRController3D) -> void:
	if button in [&"grip_click", &"grip", &"trigger_click"]:
		_try_grab(hand)


func _on_hand_button_released(button: StringName, hand: XRController3D) -> void:
	if button in [&"grip_click", &"grip", &"trigger_click"]:
		held_anchors.erase(hand)


func _try_grab(hand: XRController3D) -> void:
	var ray := hand.get_node_or_null("AimRay") as RayCast3D
	if ray == null:
		return
	ray.force_raycast_update()
	var target := ray.get_collider()
	if target is Area3D and target.is_in_group("grip_anchor"):
		held_anchors[hand] = target


func _apply_grips() -> void:
	var target_sum := Vector3.ZERO
	var count := 0
	for hand in held_anchors:
		var anchor := held_anchors[hand] as Area3D
		if not is_instance_valid(anchor):
			continue
		var hand_local: Vector3
		if hand is XRController3D and is_instance_valid(hand):
			hand_local = origin.to_local(hand.global_position)
		elif hand == "desktop":
			hand_local = origin.to_local(camera.global_position)
		else:
			continue
		target_sum += anchor.global_position - origin.global_basis * hand_local
		count += 1
	if count > 0:
		origin.global_position = target_sum / float(count)


func _move_desktop(delta: float) -> void:
	var move := Vector3.ZERO
	var forward := -origin.global_basis.z
	var right := origin.global_basis.x
	if Input.is_key_pressed(KEY_W) or Input.is_key_pressed(KEY_UP):
		move += forward
	if Input.is_key_pressed(KEY_S) or Input.is_key_pressed(KEY_DOWN):
		move -= forward
	if Input.is_key_pressed(KEY_D) or Input.is_key_pressed(KEY_RIGHT):
		move += right
	if Input.is_key_pressed(KEY_A) or Input.is_key_pressed(KEY_LEFT):
		move -= right
	if Input.is_key_pressed(KEY_SPACE):
		move += Vector3.UP
	if Input.is_key_pressed(KEY_CTRL):
		move -= Vector3.UP
	if move.length_squared() > 0.0:
		origin.global_position += move.normalized() * 4.5 * delta
	if Input.is_key_pressed(KEY_E) and held_anchors.is_empty():
		var anchor := _desktop_aimed_anchor()
		if anchor:
			held_anchors["desktop"] = anchor
	if not Input.is_key_pressed(KEY_E):
		held_anchors.erase("desktop")


func _desktop_aimed_anchor() -> Area3D:
	var from := camera.global_position
	var to := from + -camera.global_basis.z * 7.0
	var query := PhysicsRayQueryParameters3D.create(from, to, 2)
	query.collide_with_areas = true
	var result := get_world_3d().direct_space_state.intersect_ray(query)
	if result and result.collider is Area3D and result.collider.is_in_group("grip_anchor"):
		return result.collider
	return null


func _snap_to_ground() -> void:
	if player_velocity.y > 0.0:
		return
	var from := origin.global_position + Vector3.UP * 0.12
	var to := origin.global_position + Vector3.DOWN * 0.24
	var query := PhysicsRayQueryParameters3D.create(from, to, 1)
	var result := get_world_3d().direct_space_state.intersect_ray(query)
	if result:
		origin.global_position.y = result.position.y
		player_velocity.y = 0.0


func _check_seeds() -> void:
	for seed in seed_areas.duplicate():
		if is_instance_valid(seed) and camera.global_position.distance_to(seed.global_position) < 1.2:
			seed_count += 1
			seed.queue_free()
			seed_areas.erase(seed)


func _check_checkpoints() -> void:
	for i in island_centers.size():
		var center := island_centers[i]
		var delta := origin.global_position - center
		if Vector2(delta.x, delta.z).length() < island_radii[i] * 0.56 and absf(delta.y) < 2.2:
			checkpoint_index = maxi(checkpoint_index, i)


func _check_finish() -> void:
	if seed_count >= SEED_TOTAL and camera.global_position.distance_to(finish_position) < 1.9:
		finished = true
		hud.text = "CANOPY RUN COMPLETE\nSix Sunseeds gathered. The Moonbloom is yours."


func _respawn() -> void:
	origin.global_position = island_centers[checkpoint_index] + Vector3(0.0, 0.05, 1.0)
	player_velocity = Vector3.ZERO
	held_anchors.clear()


func _update_hud() -> void:
	if hud == null or finished:
		return
	var prompt := "Grip a glowing vine, pull, then release." if xr_active else "WASD move  |  E grab  |  Space / Ctrl rise and drop"
	hud.text = "MONKET  //  CANOPY RUN\nSUNSEEDS  %d / %d     CHECKPOINT  %d / 5\n%s\nTIME  %02d:%02d" % [
		seed_count,
		SEED_TOTAL,
		checkpoint_index + 1,
		prompt,
		int(elapsed / 60.0),
		int(elapsed) % 60
	]


func _add_mesh(
	parent: Node3D,
	mesh: Mesh,
	material: Material,
	position: Vector3,
	scale := Vector3.ONE
) -> MeshInstance3D:
	var instance := MeshInstance3D.new()
	instance.mesh = mesh
	instance.material_override = material
	instance.position = position
	instance.scale = scale
	parent.add_child(instance)
	return instance
