"""Muse Save Video - standalone save node (Muse Collective)."""
from . import muse_save_video as _node

NODE_CLASS_MAPPINGS, NODE_DISPLAY_NAME_MAPPINGS = _node.mappings()
_node.register_routes()
WEB_DIRECTORY = "./js"
__all__ = ["NODE_CLASS_MAPPINGS", "NODE_DISPLAY_NAME_MAPPINGS", "WEB_DIRECTORY"]
