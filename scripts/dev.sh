#!/bin/bash

# Development Workflow Script
# This script helps with local development and testing

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

print_status() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

print_header() {
    echo -e "${BLUE}[DEV]${NC} $1"
}

# Function to show help
show_help() {
    echo "Development Workflow Script"
    echo ""
    echo "Usage: $0 [command]"
    echo ""
    echo "Commands:"
    echo "  start     - Start development server"
    echo "  build     - Build for production"
    echo "  test      - Run tests"
    echo "  clean     - Clean build artifacts"
    echo "  commit    - Commit changes with message"
    echo "  status    - Show git status"
    echo "  logs      - Show recent git commits"
    echo "  help      - Show this help"
    echo ""
    echo "Examples:"
    echo "  $0 start                    # Start dev server"
    echo "  $0 commit 'Add new feature' # Commit changes"
    echo "  $0 build                    # Build for production"
}

# Function to start development server
start_dev() {
    print_header "Starting development server..."
    
    # Check if .env exists
    if [ ! -f ".env" ]; then
        print_warning ".env file not found. Creating from template..."
        cp .env.example .env
        print_warning "Please edit .env with your configuration values!"
    fi
    
    # Install dependencies if needed
    if [ ! -d "node_modules" ]; then
        print_status "Installing dependencies..."
        npm install
    fi
    
    print_status "Starting development server on http://localhost:3000"
    npm run dev
}

# Function to build application
build_app() {
    print_header "Building application..."
    npm run build
    print_status "Build completed successfully!"
}

# Function to run tests
run_tests() {
    print_header "Running tests..."
    if [ -f "package.json" ] && grep -q '"test"' package.json; then
        npm test
    else
        print_warning "No tests configured. Add a 'test' script to package.json"
    fi
}

# Function to clean build artifacts
clean_build() {
    print_header "Cleaning build artifacts..."
    rm -rf dist/
    rm -rf node_modules/.cache/
    print_status "Clean completed!"
}

# Function to commit changes
commit_changes() {
    local message="$1"
    
    if [ -z "$message" ]; then
        print_error "Please provide a commit message"
        echo "Usage: $0 commit 'Your commit message'"
        exit 1
    fi
    
    print_header "Committing changes..."
    
    # Check if there are changes to commit
    if git diff-index --quiet HEAD --; then
        print_warning "No changes to commit"
        exit 0
    fi
    
    # Add all changes
    git add .
    
    # Commit with message
    git commit -m "$message"
    
    print_status "Changes committed successfully!"
    
    # Show what was committed
    echo ""
    print_status "Committed changes:"
    git show --stat HEAD
}

# Function to show git status
show_status() {
    print_header "Git Status"
    git status
    echo ""
    print_header "Recent Commits"
    git log --oneline -5
}

# Function to show recent commits
show_logs() {
    print_header "Recent Commits"
    git log --oneline -10
}

# Main script logic
case "${1:-help}" in
    "start")
        start_dev
        ;;
    "build")
        build_app
        ;;
    "test")
        run_tests
        ;;
    "clean")
        clean_build
        ;;
    "commit")
        commit_changes "$2"
        ;;
    "status")
        show_status
        ;;
    "logs")
        show_logs
        ;;
    "help"|*)
        show_help
        ;;
esac
