from server import app, init_db
import live_config
import live_mail
import prototype_store

with app.app_context():
    init_db()
if live_config.private_mode():
    if not live_config.secret("QUOTE_OPERATOR_PASSWORD"):
        raise RuntimeError("A private workspace requires an operator password.")
    live_mail.start(prototype_store.private_scope())
