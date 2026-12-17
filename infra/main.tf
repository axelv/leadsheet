# Leadsheet's cloud resources, in Google Cloud project leadsheet-app-o310.
#
# The "my sounds" bucket holds instruments built from the owner's own MainStage
# samples (app/scripts/import-mainstage.mjs, uploaded by `pnpm upload-mainstage`).
# Apple's license allows playing those samples, not redistributing them, so the
# bucket must stay private: public access prevention is enforced and only the
# accounts in var.sound_readers can read it. The browser reads it through the
# Cloud Storage JSON API, which needs no bucket CORS configuration.
#
# Not covered here (no Terraform resource for it): adding the scope
# https://www.googleapis.com/auth/devstorage.read_only to the OAuth consent
# screen (Google Auth Platform → Data access).

terraform {
  required_version = ">= 1.5"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 6.0"
    }
  }
  # State is kept locally (infra/terraform.tfstate, git-ignored). Move it to a
  # GCS backend if more than one person applies this.
}

provider "google" {
  project = var.project
}

resource "google_project_service" "storage" {
  service            = "storage.googleapis.com"
  disable_on_destroy = false
}

resource "google_storage_bucket" "sounds" {
  name     = var.sounds_bucket
  location = var.location

  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  # holds samples that can be rebuilt with `pnpm import-mainstage`
  force_destroy = true

  depends_on = [google_project_service.storage]
}

# authoritative: replaces any other grant of this role on the bucket
resource "google_storage_bucket_iam_binding" "sound_readers" {
  bucket  = google_storage_bucket.sounds.name
  role    = "roles/storage.objectViewer"
  members = [for email in var.sound_readers : "user:${email}"]
}

output "sounds_bucket" {
  description = "Set this as VITE_SAMPLES_BUCKET (app/.env.local and the repository variable)."
  value       = google_storage_bucket.sounds.name
}
